fn main() {
    // The webview may call only these commands (docs/architecture/security.md#tauri-app rule 4).
    let commands = &[
        "server",
        "set_server",
        "signed_in",
        "sign_in",
        "reauthenticate",
        "forget_session",
        "api_request",
        "save_score_file",
    ];
    let attributes = tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(commands));
    if let Err(error) = tauri_build::try_build(attributes) {
        eprintln!("{error:#}");
        std::process::exit(1);
    }
}
