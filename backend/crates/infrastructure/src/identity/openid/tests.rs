use std::sync::{Arc, LazyLock, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use aws_lc_rs::rand::SystemRandom;
use aws_lc_rs::rsa::{KeyPair, KeySize, PublicKeyComponents};
use aws_lc_rs::signature::{KeyPair as _, RSA_PKCS1_SHA256};
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Form, Json, Router};
use serde_json::{Value, json};

use super::*;

const CLIENT_ID: &str = "selah";
const CLIENT_SECRET: &str = "client secret";
const CODE: &str = "code";
const REDIRECT_URI: &str = "https://selah.test/api/v1/sign-in/google/callback";

static GOOGLE_KEY: LazyLock<KeyPair> = LazyLock::new(|| KeyPair::generate(KeySize::Rsa2048).unwrap());
static OTHER_KEY: LazyLock<KeyPair> = LazyLock::new(|| KeyPair::generate(KeySize::Rsa2048).unwrap());

fn verifier() -> String {
    "v".repeat(64)
}

fn b64(bytes: &[u8]) -> String {
    URL_SAFE_NO_PAD.encode(bytes)
}

fn sign(claims: &Value, key: &KeyPair) -> String {
    let header = b64(json!({"alg": "RS256", "kid": "google-key", "typ": "JWT"})
        .to_string()
        .as_bytes());
    let input = format!("{header}.{}", b64(claims.to_string().as_bytes()));
    let mut signature = vec![0; key.public_modulus_len()];
    key.sign(
        &RSA_PKCS1_SHA256,
        &SystemRandom::new(),
        input.as_bytes(),
        &mut signature,
    )
    .unwrap();
    format!("{input}.{}", b64(&signature))
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs()
}

/// What the fake provider answers.
struct Answer {
    discovered_issuer: Option<String>,
    claims: Value,
    key: &'static KeyPair,
    token_status: StatusCode,
}

#[derive(Clone)]
struct Fake {
    issuer: String,
    answer: Arc<Mutex<Answer>>,
}

async fn discovery(State(fake): State<Fake>) -> Json<Value> {
    let issuer = fake.answer.lock().unwrap().discovered_issuer.clone();
    let issuer = issuer.unwrap_or_else(|| fake.issuer.clone());
    Json(json!({
        "issuer": issuer,
        "authorization_endpoint": "https://accounts.google.test/auth?prompt=select_account",
        "token_endpoint": format!("{}/token", fake.issuer),
        "jwks_uri": format!("{}/keys", fake.issuer),
    }))
}

async fn keys() -> Json<Value> {
    let public = PublicKeyComponents::<Vec<u8>>::from(GOOGLE_KEY.public_key());
    Json(
        json!({"keys": [{"kty": "RSA", "kid": "google-key", "alg": "RS256", "use": "sig",
        "n": b64(&public.n), "e": b64(&public.e)}]}),
    )
}

async fn token(State(fake): State<Fake>, Form(form): Form<Vec<(String, String)>>) -> Response {
    let expected = [
        ("grant_type", "authorization_code"),
        ("code", CODE),
        ("redirect_uri", REDIRECT_URI),
        ("client_id", CLIENT_ID),
        ("client_secret", CLIENT_SECRET),
        ("code_verifier", &verifier()),
    ]
    .map(|(name, value)| (name.to_owned(), value.to_owned()));
    if form != expected {
        return (StatusCode::BAD_REQUEST, Json(json!({"error": "invalid_grant"}))).into_response();
    }
    let answer = fake.answer.lock().unwrap();
    let body = Json(json!({"id_token": sign(&answer.claims, answer.key), "token_type": "Bearer"}));
    (answer.token_status, body).into_response()
}

async fn start_fake() -> (OpenIdClient, Arc<Mutex<Answer>>) {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let issuer = format!("http://{}", listener.local_addr().unwrap());
    let answer = Arc::new(Mutex::new(Answer {
        discovered_issuer: None,
        claims: json!({
            "iss": issuer, "aud": CLIENT_ID, "sub": "subject", "exp": now() + 300, "iat": now(),
            "email": "member@example.org", "email_verified": true, "name": "Member", "hd": "example.org", "nonce": "nonce",
        }),
        key: &GOOGLE_KEY,
        token_status: StatusCode::OK,
    }));
    let fake = Fake {
        issuer: issuer.clone(),
        answer: answer.clone(),
    };
    let app = Router::new()
        .route("/.well-known/openid-configuration", get(discovery))
        .route("/keys", get(keys))
        .route("/token", post(token))
        .with_state(fake);
    tokio::spawn(async move { axum::serve(listener, app).await });
    (client_of(&issuer), answer)
}

fn client_of(issuer: &str) -> OpenIdClient {
    OpenIdClient::new(OpenIdSettings {
        issuer: issuer.to_owned(),
        client_id: CLIENT_ID.to_owned(),
        client_secret: CLIENT_SECRET.to_owned(),
        redirect_uri: REDIRECT_URI.to_owned(),
    })
    .unwrap()
}

#[tokio::test]
async fn the_authorization_url_asks_for_a_code_with_pkce_state_and_nonce() {
    let (client, _) = start_fake().await;
    let url = client.authorization_url("state", "nonce", &verifier()).await.unwrap();
    let url = Url::parse(&url).unwrap();
    let pairs: Vec<(String, String)> = url.query_pairs().into_owned().collect();
    let pair = |name: &str, value: &str| (name.to_owned(), value.to_owned());
    assert_eq!(url.host_str(), Some("accounts.google.test"));
    assert_eq!(
        pairs,
        [
            pair("prompt", "select_account"),
            pair("response_type", "code"),
            pair("client_id", CLIENT_ID),
            pair("redirect_uri", REDIRECT_URI),
            pair("scope", "openid email profile"),
            pair("state", "state"),
            pair("nonce", "nonce"),
            pair("code_challenge", &challenge(&verifier())),
            pair("code_challenge_method", "S256"),
        ]
    );
}

#[test]
fn the_challenge_is_the_s256_challenge_of_rfc_7636_appendix_b() {
    assert_eq!(
        challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
        "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
    );
}

#[tokio::test]
async fn a_valid_id_token_gives_the_account() {
    let (client, _) = start_fake().await;
    let account = client.redeem(CODE, &verifier()).await.unwrap();
    assert_eq!(
        account,
        Some(ProviderAccount {
            subject: "subject".to_owned(),
            email: Some("member@example.org".to_owned()),
            email_verified: true,
            name: Some("Member".to_owned()),
            hosted_domain: Some("example.org".to_owned()),
            nonce: Some("nonce".to_owned()),
        })
    );
}

#[tokio::test]
async fn an_id_token_without_email_verified_or_hd_gives_an_unverified_email_without_a_domain() {
    let (client, answer) = start_fake().await;
    {
        let mut answer = answer.lock().unwrap();
        let claims = answer.claims.as_object_mut().unwrap();
        claims.remove("email_verified");
        claims.remove("hd");
    }
    let account = client.redeem(CODE, &verifier()).await.unwrap().unwrap();
    assert!(!account.email_verified);
    assert_eq!(account.hosted_domain, None);
}

#[tokio::test]
async fn an_id_token_with_another_signature_issuer_audience_or_an_expiry_in_the_past_gives_no_account() {
    let changes: [fn(&mut Answer); 5] = [
        |answer| answer.key = &OTHER_KEY,
        |answer| answer.claims["iss"] = json!("https://accounts.google.test"),
        |answer| answer.claims["aud"] = json!("another client"),
        |answer| answer.claims["exp"] = json!(now() - 600),
        |answer| drop(answer.claims.as_object_mut().unwrap().remove("sub")),
    ];
    for (index, change) in changes.into_iter().enumerate() {
        let (client, answer) = start_fake().await;
        change(&mut answer.lock().unwrap());
        assert_eq!(client.redeem(CODE, &verifier()).await, Ok(None), "change {index}");
    }
}

#[tokio::test]
async fn a_code_that_the_provider_refuses_gives_no_account() {
    let (client, _) = start_fake().await;
    assert_eq!(client.redeem("forged", &verifier()).await, Ok(None));
    assert_eq!(client.redeem(CODE, &"w".repeat(64)).await, Ok(None));
}

#[tokio::test]
async fn a_provider_error_or_an_unreachable_provider_is_unavailable() {
    let (client, answer) = start_fake().await;
    answer.lock().unwrap().token_status = StatusCode::INTERNAL_SERVER_ERROR;
    assert!(matches!(
        client.redeem(CODE, &verifier()).await,
        Err(AppError::Unavailable(_))
    ));

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let closed = format!("http://{}", listener.local_addr().unwrap());
    drop(listener);
    let unreachable = client_of(&closed);
    assert!(matches!(
        unreachable.authorization_url("state", "nonce", &verifier()).await,
        Err(AppError::Unavailable(_))
    ));
    assert!(matches!(
        unreachable.redeem(CODE, &verifier()).await,
        Err(AppError::Unavailable(_))
    ));
}

#[tokio::test]
async fn a_discovery_document_of_another_issuer_is_refused() {
    let (client, answer) = start_fake().await;
    answer.lock().unwrap().discovered_issuer = Some("https://evil.test".to_owned());
    assert!(matches!(
        client.authorization_url("state", "nonce", &verifier()).await,
        Err(AppError::Unexpected(_))
    ));
}
