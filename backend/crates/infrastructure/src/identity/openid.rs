use std::time::Duration;

use application::error::{AppError, PortFuture};
use application::identity::provider::{OpenIdProvider, ProviderAccount};
use aws_lc_rs::digest::{SHA256, digest};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use jsonwebtoken::jwk::JwkSet;
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use reqwest::{Client, Url};
use serde::Deserialize;
use serde::de::DeserializeOwned;

// Finishing a sign-in makes three provider calls in a row, which must fit in the API's 30-second request timeout.
const TIMEOUT: Duration = Duration::from_secs(8);

/// What the operator configures for one `OpenID` Connect provider, and the URL its callback reaches selah at.
pub struct OpenIdSettings {
    pub issuer: String,
    pub client_id: String,
    pub client_secret: String,
    pub redirect_uri: String,
}

/// An `OpenID` Connect provider reached with the authorization code flow and PKCE.
pub struct OpenIdClient {
    settings: OpenIdSettings,
    http: Client,
}

#[derive(Deserialize)]
struct Discovery {
    issuer: String,
    authorization_endpoint: String,
    token_endpoint: String,
    jwks_uri: String,
}

#[derive(Deserialize)]
struct TokenResponse {
    id_token: String,
}

#[derive(Deserialize)]
struct Claims {
    sub: String,
    email: Option<String>,
    #[serde(default)]
    email_verified: bool,
    name: Option<String>,
    hd: Option<String>,
    nonce: Option<String>,
}

impl OpenIdClient {
    /// # Errors
    ///
    /// Returns an error when the TLS backend cannot start.
    pub fn new(settings: OpenIdSettings) -> Result<Self, reqwest::Error> {
        let http = Client::builder()
            .timeout(TIMEOUT)
            .redirect(reqwest::redirect::Policy::none())
            .build()?;
        Ok(Self { settings, http })
    }

    // shortcut: fetches the discovery document and the keys on every sign-in; cache them once sign-ins are frequent.
    async fn discover(&self) -> Result<Discovery, AppError> {
        let issuer = &self.settings.issuer;
        let url = format!("{}/.well-known/openid-configuration", issuer.trim_end_matches('/'));
        let discovery: Discovery = self.get_json(&url).await?;
        if discovery.issuer != *issuer {
            return Err(AppError::Unexpected(format!(
                "the discovery document of {issuer} names the issuer {}",
                discovery.issuer
            )));
        }
        Ok(discovery)
    }

    async fn get_json<T: DeserializeOwned>(&self, url: &str) -> Result<T, AppError> {
        let response = self.http.get(url).send().await.map_err(|error| unavailable(&error))?;
        response
            .error_for_status()
            .map_err(|error| unavailable(&error))?
            .json()
            .await
            .map_err(|error| unavailable(&error))
    }

    async fn authorize(&self, state: &str, nonce: &str, verifier: &str) -> Result<String, AppError> {
        let discovery = self.discover().await?;
        let mut url = Url::parse(&discovery.authorization_endpoint)
            .map_err(|error| AppError::Unexpected(format!("the authorization endpoint is not a URL: {error}")))?;
        url.query_pairs_mut()
            .append_pair("response_type", "code")
            .append_pair("client_id", &self.settings.client_id)
            .append_pair("redirect_uri", &self.settings.redirect_uri)
            .append_pair("scope", "openid email profile")
            .append_pair("state", state)
            .append_pair("nonce", nonce)
            .append_pair("code_challenge", &challenge(verifier))
            .append_pair("code_challenge_method", "S256");
        Ok(url.into())
    }

    async fn exchange(&self, code: &str, verifier: &str) -> Result<Option<ProviderAccount>, AppError> {
        let discovery = self.discover().await?;
        let settings = &self.settings;
        let form = [
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", &settings.redirect_uri),
            ("client_id", &settings.client_id),
            ("client_secret", &settings.client_secret),
            ("code_verifier", verifier),
        ];
        let response = self
            .http
            .post(&discovery.token_endpoint)
            .form(&form)
            .send()
            .await
            .map_err(|error| unavailable(&error))?;
        if response.status().is_client_error() {
            return Ok(None);
        }
        let tokens: TokenResponse = response
            .error_for_status()
            .map_err(|error| unavailable(&error))?
            .json()
            .await
            .map_err(|error| unavailable(&error))?;
        let keys: JwkSet = self.get_json(&discovery.jwks_uri).await?;
        Ok(verify(&tokens.id_token, &keys, &discovery.issuer, &settings.client_id))
    }
}

fn unavailable(error: &reqwest::Error) -> AppError {
    AppError::Unavailable(format!("OpenID Connect provider: {error}"))
}

/// The PKCE challenge of the `S256` method (RFC 7636).
fn challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(digest(&SHA256, verifier.as_bytes()))
}

/// The claims of the ID token when its RS256 signature, issuer, audience and expiry check out.
fn verify(id_token: &str, keys: &JwkSet, issuer: &str, audience: &str) -> Option<ProviderAccount> {
    let header = decode_header(id_token).ok()?;
    let key = DecodingKey::from_jwk(keys.find(header.kid.as_deref()?)?).ok()?;
    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_required_spec_claims(&["exp", "iss", "aud", "sub"]);
    // Google names the issuer with or without the scheme:
    // https://developers.google.com/identity/openid-connect/openid-connect#validatinganidtoken
    validation.set_issuer(&[issuer, issuer.trim_start_matches("https://")]);
    validation.set_audience(&[audience]);
    let claims = decode::<Claims>(id_token, &key, &validation).ok()?.claims;
    Some(ProviderAccount {
        subject: claims.sub,
        email: claims.email,
        email_verified: claims.email_verified,
        name: claims.name,
        hosted_domain: claims.hd,
        nonce: claims.nonce,
    })
}

impl OpenIdProvider for OpenIdClient {
    fn authorization_url<'a>(&'a self, state: &'a str, nonce: &'a str, verifier: &'a str) -> PortFuture<'a, String> {
        Box::pin(self.authorize(state, nonce, verifier))
    }

    fn redeem<'a>(&'a self, code: &'a str, verifier: &'a str) -> PortFuture<'a, Option<ProviderAccount>> {
        Box::pin(self.exchange(code, verifier))
    }
}

#[cfg(test)]
mod tests;
