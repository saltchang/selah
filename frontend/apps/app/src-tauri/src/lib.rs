//! The Rust process of the Tauri App. It owns the server URL, the sign-in in the system browser and the token of the
//! App session, and sends the webview's API requests with that token (docs/architecture/security.md#tauri-app).

mod server;
mod sign_in;

use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use keyring_core::Entry;
use serde::{Deserialize, Serialize};
use tauri::ipc::Response;
use tauri::{AppHandle, Emitter, Manager, State};
#[cfg(not(target_os = "android"))]
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::{FsExt, OpenOptions};
use tauri_plugin_opener::OpenerExt;
use ureq::http::{Request, Response as HttpResponse, StatusCode};
use ureq::{Agent, Body};
use url::Url;

use crate::server::Outdated;
use crate::sign_in::PendingSignIn;

const SIGNED_IN: &str = "signed-in";
const SIGN_IN_FAILED: &str = "sign-in-failed";
const REAUTHENTICATED: &str = "reauthenticated";
const REAUTHENTICATION_FAILED: &str = "reauthentication-failed";
const SERVER_OUTDATED: &str = "server-outdated";
const APP_OUTDATED: &str = "app-outdated";
/// The largest response the App reads: a score file of the server's largest size, 50 MiB, and 1 MiB to spare.
const RESPONSE_LIMIT: u64 = 51 * 1024 * 1024;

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
struct ResponseHead {
    status: u16,
    headers: Vec<(String, String)>,
}

#[derive(Deserialize)]
struct AppSession {
    token: String,
}

struct Selah {
    server_file: PathBuf,
    server: Mutex<Option<Url>>,
    /// Lets one deep link at a time take the pending sign-in from the secure storage.
    pending: Mutex<()>,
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

/// The sign-in on this server that waits for its deep link, in the operating system's secure storage.
fn pending_entry(server: &Url) -> Result<Entry, Failure> {
    Entry::new("selah-sign-in", server.as_str()).map_err(|_| Failure::Storage)
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_secs())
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

/// Opens the page that signs the member in, or that verifies them again, in the system browser.
fn open_sign_in(app: &AppHandle, state: &Selah, reauthenticates: bool) -> Result<(), Failure> {
    let server = state.server()?;
    let (pending, page) = sign_in::begin(&server, rand::random(), rand::random(), now(), reauthenticates);
    let stored = pending.stored().ok_or(Failure::Storage)?;
    let entry = pending_entry(&server)?;
    entry.set_password(&stored).map_err(|_| Failure::Storage)?;
    app.opener().open_url(page.as_str(), None::<&str>).map_err(|_| {
        // No deep link comes back when the browser did not open.
        let _ = entry.delete_credential();
        Failure::Unreachable
    })
}

#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri passes the arguments of a command by value"
)]
#[tauri::command]
fn sign_in(app: AppHandle, state: State<'_, Arc<Selah>>) -> Result<(), Failure> {
    open_sign_in(&app, &state, false)
}

#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri passes the arguments of a command by value"
)]
#[tauri::command]
fn reauthenticate(app: AppHandle, state: State<'_, Arc<Selah>>) -> Result<(), Failure> {
    open_sign_in(&app, &state, true)
}

#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri passes the arguments of a command by value"
)]
#[tauri::command]
fn forget_session(state: State<'_, Arc<Selah>>) -> Result<(), Failure> {
    forget_token(&state.server()?);
    Ok(())
}

/// Sends a request to the server's API with the token, and tells the webview when the server or the App is outdated.
fn send(app: &AppHandle, state: &Selah, server: &Url, request: ApiRequest) -> Result<HttpResponse<Body>, Failure> {
    if !server::is_api(&request.path) {
        return Err(Failure::NotApi);
    }
    let url = server.join(&request.path).map_err(|_| Failure::NotApi)?;
    let headers = request.headers.iter().filter(|(name, _)| server::passes_on(name));
    let mut builder = headers.fold(
        Request::builder().method(request.method.as_str()).uri(url.as_str()),
        |builder, (name, value)| builder.header(name, value),
    );
    if let Some(token) = token(server) {
        builder = builder.header("authorization", format!("Bearer {token}"));
    }
    let outgoing = builder
        .body(request.body.unwrap_or_default())
        .map_err(|_| Failure::NotApi)?;
    let response = state.http.run(outgoing).map_err(|_| Failure::Unreachable)?;

    let release = response
        .headers()
        .get("selah-version")
        .and_then(|value| value.to_str().ok());
    if let Some(outdated) = release.and_then(server::outdated) {
        let event = match outdated {
            Outdated::Server => SERVER_OUTDATED,
            Outdated::App => APP_OUTDATED,
        };
        let _ = app.emit(event, ());
    }
    Ok(response)
}

fn body_of(response: &mut HttpResponse<Body>) -> Result<Vec<u8>, Failure> {
    response
        .body_mut()
        .with_config()
        .limit(RESPONSE_LIMIT)
        .read_to_vec()
        .map_err(|_| Failure::Unreachable)
}

#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri passes the arguments of a command by value"
)]
#[tauri::command(async)]
fn api_request(app: AppHandle, state: State<'_, Arc<Selah>>, request: ApiRequest) -> Result<Response, Failure> {
    let server = state.server()?;
    let mut response = send(&app, &state, &server, request)?;
    if response.status() == StatusCode::UNAUTHORIZED {
        forget_token(&server);
    }
    let head = serde_json::to_vec(&ResponseHead {
        status: response.status().as_u16(),
        headers: response
            .headers()
            .iter()
            .filter_map(|(name, value)| Some((name.to_string(), value.to_str().ok()?.to_owned())))
            .collect(),
    })
    .map_err(|_| Failure::Unreachable)?;
    let body = body_of(&mut response)?;
    server::framed(&head, &body)
        .map(Response::new)
        .ok_or(Failure::Unreachable)
}

/// Writes a score file where the member picks, and gives the status of the server's response. It keeps the token after
/// a 401, so the next `api_request` learns from the server whether the session was revoked.
#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri passes the arguments of a command by value"
)]
#[tauri::command(async)]
fn save_score_file(app: AppHandle, state: State<'_, Arc<Selah>>, file_id: &str, name: &str) -> Result<u16, Failure> {
    let request = ApiRequest {
        method: "GET".to_owned(),
        path: format!("/api/v1/score-files/{file_id}/content"),
        headers: Vec::new(),
        body: None,
    };
    let mut response = send(&app, &state, &state.server()?, request)?;
    let status = response.status();
    if status != StatusCode::OK {
        return Ok(status.as_u16());
    }
    let body = body_of(&mut response)?;
    if let Some(place) = app.dialog().file().set_file_name(name).blocking_save_file() {
        // On Android the place is a content URI, which only the file system plugin opens.
        let mut options = OpenOptions::new();
        options.write(true).create(true).truncate(true);
        app.fs()
            .open(place, options)
            .and_then(|mut file| file.write_all(&body))
            .map_err(|_| Failure::Storage)?;
    }
    Ok(status.as_u16())
}

/// The App authorization code of a deep link that answers the pending sign-in, with that sign-in. The App takes the
/// sign-in out of the secure storage, so it answers one deep link only, and drops it once it is too old.
fn answer_of(state: &Selah, link: &Url) -> Option<(String, PendingSignIn)> {
    let _one_at_a_time = state.pending.lock().ok()?;
    let entry = pending_entry(&state.server().ok()?).ok()?;
    let Some(pending) = PendingSignIn::from_stored(&entry.get_password().ok()?, now()) else {
        let _ = entry.delete_credential();
        return None;
    };
    let code = pending.code_in(link)?;
    entry.delete_credential().ok()?;
    Some((code, pending))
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

/// Verifies the member of the App session again with the App authorization code of the deep link.
fn finish_reauthentication(state: &Selah, code: &str, pending: &PendingSignIn) -> Result<(), Failure> {
    let server = state.server()?;
    let url = server
        .join("/api/v1/reauthentication/app")
        .map_err(|_| Failure::NotApi)?;
    let token = token(&server).ok_or(Failure::Storage)?;
    let response = state
        .http
        .post(url.as_str())
        .header("authorization", format!("Bearer {token}"))
        .send_json(serde_json::json!({ "code": code, "code_verifier": pending.verifier() }))
        .map_err(|_| Failure::Unreachable)?;
    if response.status() == StatusCode::NO_CONTENT {
        Ok(())
    } else {
        Err(Failure::Unreachable)
    }
}

/// Uses the App authorization code of the deep link, and returns the event that tells the webview the result.
fn finish(state: &Selah, code: &str, pending: &PendingSignIn) -> &'static str {
    let (result, done, failed) = if pending.reauthenticates() {
        (
            finish_reauthentication(state, code, pending),
            REAUTHENTICATED,
            REAUTHENTICATION_FAILED,
        )
    } else {
        (finish_sign_in(state, code, pending), SIGNED_IN, SIGN_IN_FAILED)
    };
    if result.is_ok() { done } else { failed }
}

fn on_deep_links(app: &AppHandle, links: Vec<Url>) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Arc<Selah>>();
        // A link that does not answer the pending sign-in, such as a second tap on the same web page, changes nothing.
        for (code, pending) in links.iter().filter_map(|link| answer_of(&state, link)) {
            let _ = app.emit(finish(&state, &code, &pending), ());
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
        pending: Mutex::new(()),
        http: Agent::new_with_config(Agent::config_builder().http_status_as_error(false).build()),
    }));

    // A Linux desktop without an installed package learns the selah scheme here.
    #[cfg(target_os = "linux")]
    app.deep_link().register_all()?;
    #[cfg(not(target_os = "android"))]
    {
        let handle = app.handle().clone();
        app.deep_link()
            .on_open_url(move |event| on_deep_links(&handle, event.urls()));
        if let Some(links) = app.deep_link().get_current()? {
            on_deep_links(app.handle(), links);
        }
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
        // Only `save_score_file` uses these two. The webview has no permission for their commands.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(setup)
        .invoke_handler(tauri::generate_handler![
            server,
            set_server,
            signed_in,
            sign_in,
            reauthenticate,
            forget_session,
            api_request,
            save_score_file
        ])
        .build(tauri::generate_context!())
        .expect("Tauri starts the App")
        .run(on_run_event);
}

/// On Android the deep-link plugin misses a link that comes before the plugin loads, as when Android ends the App's
/// process and recreates the activity for the link. tao reads the link of every activity's start and new intent, and
/// Tauri passes it on as `RunEvent::Opened` after `setup`.
#[cfg(target_os = "android")]
fn on_run_event(app: &AppHandle, event: tauri::RunEvent) {
    if let tauri::RunEvent::Opened { urls } = event {
        on_deep_links(app, urls);
    }
}

#[cfg(not(target_os = "android"))]
fn on_run_event(_: &AppHandle, _: tauri::RunEvent) {}
