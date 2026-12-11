use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;

use application::clock::Clock;
use application::error::AppError;
use application::identity::Throttle;
use axum::extract::{ConnectInfo, Request, State};
use axum::http::HeaderMap;
use axum::middleware::Next;
use axum::response::Response;

use crate::problem::Problem;

const FORWARDED_FOR: &str = "x-forwarded-for";

/// Counts the requests of each client address to one route (docs/architecture/security.md threats 1 and 8).
pub struct ClientLimit {
    throttle: Throttle<IpAddr>,
    trusted_proxies: Arc<[IpAddr]>,
    clock: Arc<dyn Clock>,
}

impl ClientLimit {
    pub fn new(limit: usize, window: Duration, trusted_proxies: Arc<[IpAddr]>, clock: Arc<dyn Clock>) -> Self {
        Self {
            throttle: Throttle::new(limit, window),
            trusted_proxies,
            clock,
        }
    }
}

/// The connection's peer. When the peer is a trusted reverse proxy, the last address in `X-Forwarded-For`, which the
/// proxy added (docs/architecture/architecture.md#設定 rule 4).
fn client_address(peer: IpAddr, headers: &HeaderMap, trusted_proxies: &[IpAddr]) -> IpAddr {
    if !trusted_proxies.contains(&peer) {
        return peer;
    }
    headers
        .get_all(FORWARDED_FOR)
        .iter()
        .next_back()
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.rsplit(',').next())
        .and_then(|address| address.trim().parse::<IpAddr>().ok())
        .map_or(peer, |address| address.to_canonical())
}

/// The key that the limit counts: an IPv4 address, or the /64 network of an IPv6 address, because one IPv6 client
/// usually holds a whole /64.
fn counted(client: IpAddr) -> IpAddr {
    match client {
        IpAddr::V4(_) => client,
        IpAddr::V6(address) => IpAddr::V6(Ipv6Addr::from_bits(address.to_bits() & !u128::from(u64::MAX))),
    }
}

pub async fn apply(State(limit): State<Arc<ClientLimit>>, request: Request, next: Next) -> Result<Response, Problem> {
    // A router that `selah serve` does not run, as in the API tests, has no peer, so all its requests count as one client.
    let peer = request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED), |ConnectInfo(peer)| {
            peer.ip().to_canonical()
        });
    let client = counted(client_address(peer, request.headers(), &limit.trusted_proxies));
    limit
        .throttle
        .admit(&client, limit.clock.now())
        .map_err(AppError::RateLimited)?;
    Ok(next.run(request).await)
}

#[cfg(test)]
mod tests;
