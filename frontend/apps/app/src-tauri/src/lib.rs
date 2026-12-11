//! The Rust process of the Tauri App. It owns the server URL, the sign-in in the system browser and the token of the
//! App session, and sends the webview's API requests with that token (docs/architecture/security.md#tauri-app).

mod server;
mod sign_in;

use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use keyring_core::Entry;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;
use ureq::Agent;
use ureq::http::{Request, StatusCode};
use url::Url;

use crate::sign_in::PendingSignIn;

const SIGNED_IN: &str = "signed-in";
const SIGN_IN_FAILED: &str = "sign-in-failed";
const SERVER_OUTDATED: &str = "server-outdated";

/// Why a command failed. The webview reads it as a string such as `"noServer"`.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
enum Failure {
    InvalidServer,
    ServerOutdated,
    NoServer,
    NotApi,
    Unreachable,
    Storage,
}

#[derive(Deserialize)]
struct ApiRequest {
    method: String,
    path: String,
    headers: Vec<(String, String)>,
    body: Option<Vec<u8>>,
}

#[derive(Serialize)]
struct ApiResponse {
    status: u16,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

#[derive(Deserialize)]
struct AppSession {
    token: String,
}

struct Selah {
    server_file: PathBuf,
    server: Mutex<Option<Url>>,
    pending: Mutex<Option<PendingSignIn>>,
    http: Agent,
}

impl Selah {
    fn server(&self) -> Result<Url, Failure> {
        self.server
            .lock()
            .map_err(|_| Failure::Storage)?
            .clone()
            .ok_or(Failure::NoServer)
    }
}

/// The token of the App session on this server, in the operating system's secure storage.
fn token_entry(server: &Url) -> Result<Entry, Failure> {
    Entry::new("selah", server.as_str()).map_err(|_| Failure::Storage)
}

fn token(server: &Url) -> Option<String> {
    token_entry(server).ok()?.get_password().ok()
}

fn forget_token(server: &Url) {
    // Nothing is left to forget when the entry is missing.
    let _ = token_entry(server).map(|entry| entry.delete_credential());
}

#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri passes the arguments of a command by value"
)]
#[tauri::command]
fn server(state: State<'_, Arc<Selah>>) -> Option<String> {
    state.server().ok().map(String::from)
}

#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri passes the arguments of a command by value"
)]
#[tauri::command(async)]
fn set_server(app: AppHandle, state: State<'_, Arc<Selah>>, url: &str) -> Result<(), Failure> {
    let origin = server::origin_of(url).ok_or(Failure::InvalidServer)?;
    let probe = origin
        .join("/api/v1/app-sessions")
        .map_err(|_| Failure::InvalidServer)?;
    // An unreachable server may come back later, so only a server that answers without the App sign-in is refused.
    let answer = state
        .http
        .post(probe.as_str())
        .content_type("application/json")
        .send("{}");
    if answer.is_ok_and(|response| server::lacks_app_sign_in(response.status())) {
        let _ = app.emit(SERVER_OUTDATED, ());
        return Err(Failure::ServerOutdated);
    }
    if let Some(parent) = state.server_file.parent() {
        fs::create_dir_all(parent).map_err(|_| Failure::Storage)?;
    }
    fs::write(&state.server_file, origin.as_str()).map_err(|_| Failure::Storage)?;
    *state.server.lock().map_err(|_| Failure::Storage)? = Some(origin);
    Ok(())
}

#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri passes the arguments of a command by value"
)]
#[tauri::command]
fn signed_in(state: State<'_, Arc<Selah>>) -> bool {
    state.server().ok().and_then(|server| token(&server)).is_some()
}

#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri passes the arguments of a command by value"
)]
#[tauri::command]
fn sign_in(app: AppHandle, state: State<'_, Arc<Selah>>) -> Result<(), Failure> {
    let server = state.server()?;
    let (pending, page) = sign_in::begin(&server, rand::random(), rand::random());
    *state.pending.lock().map_err(|_| Failure::Storage)? = Some(pending);
    app.opener()
        .open_url(page.as_str(), None::<&str>)
        .map_err(|_| Failure::Unreachable)
}

#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri passes the arguments of a command by value"
)]
#[tauri::command(async)]
fn api_request(app: AppHandle, state: State<'_, Arc<Selah>>, request: ApiRequest) -> Result<ApiResponse, Failure> {
    let server = state.server()?;
    if !server::is_api(&request.path) {
        return Err(Failure::NotApi);
    }
    let url = server.join(&request.path).map_err(|_| Failure::NotApi)?;
    let headers = request.headers.iter().filter(|(name, _)| server::passes_on(name));
    let mut builder = headers.fold(
        Request::builder().method(request.method.as_str()).uri(url.as_str()),
        |builder, (name, value)| builder.header(name, value),
    );
    if let Some(token) = token(&server) {
        builder = builder.header("authorization", format!("Bearer {token}"));
    }
    let outgoing = builder
        .body(request.body.unwrap_or_default())
        .map_err(|_| Failure::NotApi)?;
    let mut response = state.http.run(outgoing).map_err(|_| Failure::Unreachable)?;

    let release = response
        .headers()
        .get("selah-version")
        .and_then(|value| value.to_str().ok());
    if release.is_some_and(|release| !server::supports(release)) {
        let _ = app.emit(SERVER_OUTDATED, ());
    }
    if response.status() == StatusCode::UNAUTHORIZED {
        forget_token(&server);
    }
    Ok(ApiResponse {
        status: response.status().as_u16(),
        headers: response
            .headers()
            .iter()
            .filter_map(|(name, value)| Some((name.to_string(), value.to_str().ok()?.to_owned())))
            .collect(),
        // shortcut: ureq reads at most 10 MB and the body crosses IPC as a JSON array of numbers, so a score
        // file over 10 MB does not open or save; send raw bytes through tauri::ipc::Response, then raise the
        // limit to 50 MB.
        body: response.body_mut().read_to_vec().map_err(|_| Failure::Unreachable)?,
    })
}

/// The App authorization code of a deep link that answers the pending sign-in, with that sign-in, which it ends.
fn answer_of(state: &Selah, link: &Url) -> Option<(String, PendingSignIn)> {
    let mut slot = state.pending.lock().ok()?;
    let code = slot.as_ref()?.code_in(link)?;
    Some((code, slot.take()?))
}

/// Trades the App authorization code of the deep link for the token of an App session.
fn finish_sign_in(state: &Selah, code: &str, pending: &PendingSignIn) -> Result<(), Failure> {
    let server = state.server()?;
    let url = server.join("/api/v1/app-sessions").map_err(|_| Failure::NotApi)?;
    let mut response = state
        .http
        .post(url.as_str())
        .send_json(serde_json::json!({ "code": code, "code_verifier": pending.verifier() }))
        .map_err(|_| Failure::Unreachable)?;
    if response.status() != StatusCode::CREATED {
        return Err(Failure::Unreachable);
    }
    let session: AppSession = response.body_mut().read_json().map_err(|_| Failure::Unreachable)?;
    token_entry(&server)?
        .set_password(&session.token)
        .map_err(|_| Failure::Storage)
}

fn on_deep_links(app: &AppHandle, links: Vec<Url>) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Arc<Selah>>();
        // A link that does not answer the pending sign-in, such as a second tap on the same web page, changes nothing.
        for (code, pending) in links.iter().filter_map(|link| answer_of(&state, link)) {
            let event = if finish_sign_in(&state, &code, &pending).is_ok() {
                SIGNED_IN
            } else {
                SIGN_IN_FAILED
            };
            let _ = app.emit(event, ());
        }
    });
}

fn use_secure_storage() {
    #[cfg(target_os = "linux")]
    if let Ok(store) = dbus_secret_service_keyring_store::Store::new() {
        keyring_core::set_default_store(store);
    }
    #[cfg(target_os = "android")]
    if let Ok(store) = android_native_keyring_store::Store::new() {
        keyring_core::set_default_store(store);
    }
}

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use_secure_storage();
    let server_file = app.path().app_config_dir()?.join("server");
    let saved = fs::read_to_string(&server_file)
        .ok()
        .and_then(|url| Url::parse(&url).ok());
    app.manage(Arc::new(Selah {
        server_file,
        server: Mutex::new(saved),
        pending: Mutex::new(None),
        http: Agent::new_with_config(Agent::config_builder().http_status_as_error(false).build()),
    }));

    // A Linux desktop without an installed package learns the selah scheme here.
    #[cfg(target_os = "linux")]
    app.deep_link().register_all()?;
    let handle = app.handle().clone();
    app.deep_link()
        .on_open_url(move |event| on_deep_links(&handle, event.urls()));
    if let Some(links) = app.deep_link().get_current()? {
        on_deep_links(app.handle(), links);
    }
    Ok(())
}

/// Starts the App.
///
/// # Panics
///
/// When Tauri cannot start the App, such as when the webview is missing.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
#[expect(
    clippy::expect_used,
    reason = "the App cannot run without Tauri, so it ends with the reason"
)]
pub fn run() {
    let builder = tauri::Builder::default();
    // On the desktop a deep link starts a second process, which hands the link to the running App and ends.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|_, _, _| {}));
    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .setup(setup)
        .invoke_handler(tauri::generate_handler![
            server,
            set_server,
            signed_in,
            sign_in,
            api_request
        ])
        .run(tauri::generate_context!())
        .expect("Tauri starts the App");
}
