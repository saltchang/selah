use std::net::SocketAddr;

use metrics_exporter_prometheus::{BuildError, Matcher, PrometheusBuilder};

/// Includes every target of `docs/architecture/README.md#後端回應時間`.
const DURATION_BUCKETS: [f64; 14] = [
    0.005, 0.01, 0.025, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 1.0, 30.0,
];
const COMMIT: &str = match option_env!("SELAH_COMMIT") {
    Some(commit) => commit,
    None => "unknown",
};

fn builder() -> Result<PrometheusBuilder, BuildError> {
    PrometheusBuilder::new().set_buckets_for_metric(
        Matcher::Full("http_server_request_duration_seconds".to_owned()),
        &DURATION_BUCKETS,
    )
}

/// Serves the metrics on their own port, apart from the HTTP port.
///
/// # Errors
///
/// Returns an error when the metrics port cannot be bound or a recorder is already installed.
pub fn install(addr: SocketAddr) -> Result<(), BuildError> {
    builder()?.with_http_listener(addr).install()?;
    record_build_info();
    Ok(())
}

fn record_build_info() {
    metrics::gauge!("selah_build_info", "version" => env!("CARGO_PKG_VERSION"), "commit" => COMMIT).set(1.0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exposes_build_info_and_request_duration_in_prometheus_format() {
        let recorder = builder().unwrap().build_recorder();
        let handle = recorder.handle();
        metrics::with_local_recorder(&recorder, || {
            record_build_info();
            metrics::histogram!("http_server_request_duration_seconds", "method" => "GET", "route" => "/health/live", "status_class" => "2xx").record(0.004);
        });
        let text = handle.render();
        assert!(
            text.contains(&format!(
                "selah_build_info{{version=\"{}\",commit=\"unknown\"}} 1",
                env!("CARGO_PKG_VERSION")
            )),
            "{text}"
        );
        assert!(text.contains("http_server_request_duration_seconds_bucket{method=\"GET\",route=\"/health/live\",status_class=\"2xx\",le=\"0.1\"} 1"), "{text}");
    }
}
