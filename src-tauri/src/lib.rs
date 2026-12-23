mod http_client;
mod models;
mod network_utils;
mod oauth;
mod streaming;
mod websocket;
#[cfg(target_os = "linux")]
mod x11_window;

use std::collections::HashMap;
use std::sync::Mutex;

use models::{ActiveStreams, ClientWrapper, PendingOAuthFlows};
use websocket::ActiveWebSockets;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let active_streams = ActiveStreams {
        streams: Mutex::new(HashMap::new()),
    };

    let active_websockets = ActiveWebSockets {
        connections: Mutex::new(HashMap::new()),
    };

    let pending_oauth_flows = PendingOAuthFlows {
        flows: Mutex::new(HashMap::new()),
    };

    #[cfg(target_os = "linux")]
    let runtime = tauri_runtime_cef::Cef::default()
        // Chromium otherwise loads browser extensions installed system-wide, such as KDE's.
        .command_line_arg("disable-extensions", None::<String>)
        // The webview has no cookies or passwords to encrypt. Asking the desktop's wallet for a key
        // would block the page from loading until the wallet is unlocked.
        .secret_storage(tauri_runtime_cef::SecretStorage::Mock);
    #[cfg(not(target_os = "linux"))]
    let runtime = tauri_runtime_wry::Wry::default();

    let builder = tauri::Builder::default().runtime(runtime);
    #[cfg(target_os = "linux")]
    let builder = builder.on_window_event(x11_window::focus_page);

    builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .manage(ClientWrapper::new())
        .manage(active_streams)
        .manage(active_websockets)
        .manage(pending_oauth_flows)
        .invoke_handler(tauri::generate_handler![
            http_client::send_request,
            streaming::stream_sse,
            streaming::cancel_stream,
            oauth::oauth2_token_exchange,
            oauth::oauth2_auth_code_flow,
            oauth::oauth2_device_flow,
            oauth::oauth2_cancel_flow,
            oauth::oauth2_refresh,
            websocket::ws_connect,
            websocket::ws_send,
            websocket::ws_disconnect,
            #[cfg(target_os = "linux")]
            x11_window::start_x11_drag,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
