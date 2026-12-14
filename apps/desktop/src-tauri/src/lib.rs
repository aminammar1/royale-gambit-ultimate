//! Rust core of the desktop app: `auth` holds the session and the keychain, `db` the local
//! SQLite store, `engine` the local Stockfish.

pub mod auth;
pub mod db;
pub mod engine;

use tauri::Manager;

/// The window's opening size in `tauri.conf.json`, in logical pixels.
const OPENING_SIZE: (f64, f64) = (1440.0, 900.0);

/// Whether a window of `OPENING_SIZE` (plus its frame) would overflow a monitor work area of
/// `width` by `height` logical pixels: a 1080p screen at 125% or 150% scale is only 1536 by 864
/// or 1280 by 720 of them.
fn overflows(width: f64, height: f64) -> bool {
    width < OPENING_SIZE.0 + 16.0 || height < OPENING_SIZE.1 + 48.0
}

/// Opens maximized where the opening size would not fit the screen, so no edge is cut off. The
/// window starts hidden (`tauri.conf.json`) and is shown once sized, so the page is never laid out
/// for a window taller than the screen (WebView2 at 125% or 150% scale).
fn fit_window(app: &tauri::App) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if let Ok(Some(monitor)) = window.current_monitor() {
        let area = monitor
            .work_area()
            .size
            .to_logical::<f64>(monitor.scale_factor());
        if overflows(area.width, area.height) {
            let _ = window.maximize();
        }
    }
    let _ = window.show();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let session = auth::session::Session::new(
        auth::keychain::OsKeychain::new(),
        auth::gateway::Gateway::from_env(),
    );
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(session)
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(db::Database::open(&dir.join("royale-gambit.sqlite3"))?);
            app.manage(engine::Engines::start());
            fit_window(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            auth::commands::auth_restore,
            auth::commands::auth_email_start,
            auth::commands::auth_email_verify,
            auth::commands::auth_lichess,
            auth::commands::auth_unlink_lichess,
            auth::commands::auth_sign_out,
            auth::commands::auth_gateway_url,
            db::commands::profile_get,
            db::commands::profile_register,
            db::commands::profile_continue_as_guest,
            db::commands::profile_claim,
            db::commands::profile_adopt,
            db::commands::profile_mark_synced,
            db::commands::settings_get,
            db::commands::settings_set,
            db::commands::game_save,
            db::commands::game_list,
            db::commands::players_list,
            db::commands::player_add,
            db::commands::player_update,
            db::commands::player_remove,
            engine::commands::engine_analyse,
            engine::commands::engine_stop,
        ]);
    let app = match app.build(tauri::generate_context!()) {
        Ok(app) => app,
        Err(err) => {
            eprintln!("error while running Royale Gambit Ultimate: {err}");
            std::process::exit(1);
        }
    };
    app.run(|handle, event| {
        // Quit Stockfish with the app, so no engine keeps searching once the window is gone.
        if let tauri::RunEvent::Exit = event
            && let Some(engine) = handle.try_state::<engine::Engines>()
        {
            tauri::async_runtime::block_on(engine.shutdown());
        }
    });
}

#[cfg(test)]
mod tests {
    use super::overflows;

    #[test]
    fn small_or_scaled_screens_open_maximized() {
        assert!(overflows(1280.0, 680.0)); // 1080p at 150%, taskbar below
        assert!(overflows(1536.0, 824.0)); // 1080p at 125%
        assert!(overflows(1366.0, 728.0)); // a common laptop
        assert!(!overflows(1920.0, 1040.0)); // 1080p at 100%
        assert!(!overflows(2560.0, 1400.0));
    }
}
