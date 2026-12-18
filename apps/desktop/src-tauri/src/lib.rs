//! Rust core of the desktop app: `auth` holds the session and the keychain, `db` the local
//! SQLite store, `engine` the local Stockfish, `video` the YouTube player page
//! and `books` the player's own PDFs (Learn).

pub mod auth;
pub mod books;
pub mod db;
pub mod engine;
pub mod video;

use tauri::Manager;

/// The window's opening size in `tauri.conf.json`, in logical pixels.
const OPENING_SIZE: (f64, f64) = (1440.0, 900.0);

/// Whether a window of `OPENING_SIZE` (plus its frame) would overflow a monitor work area of
/// `width` by `height` logical pixels: a 1080p screen at 125% or 150% scale is only 1536 by 864
/// or 1280 by 720 of them.
fn overflows(width: f64, height: f64) -> bool {
    width < OPENING_SIZE.0 + 16.0 || height < OPENING_SIZE.1 + 48.0
}

/// The screen the pages were approved on: a 1080p work area at 100% scale (taskbar below), in
/// logical pixels.
const APPROVED_AREA: (f64, f64) = (1920.0, 1032.0);
/// The smallest print, as a share of the 100% size on screen: still readable.
const ZOOM_FLOOR: f64 = 0.85;

/// The page zoom on a monitor work area of `width` by `height` logical pixels at `scale`. A
/// 1080p screen at 125% is only 1536 by 824 of them, 1280 by 672 at 150%: too narrow for the
/// layouts that switch on the window's width (Home needs 1600 for its three columns), however
/// small the text. There the page zooms out, as a browser's Ctrl+minus does, so it has the room
/// it has at 100% and prints about as large. A screen with that room (1440p at 125%, 4K at 200%)
/// keeps its scale; short windows are left to the page itself (src/app/pageSize.ts).
fn zoom_for(width: f64, height: f64, scale: f64) -> f64 {
    if scale <= 1.0 {
        return 1.0;
    }
    let fit = (width / APPROVED_AREA.0).min(height / APPROVED_AREA.1);
    fit.clamp(ZOOM_FLOOR / scale, 1.0)
}

/// Zooms the page for the screen the window is on.
fn apply_zoom(window: &tauri::WebviewWindow) {
    if let Ok(Some(monitor)) = window.current_monitor() {
        let scale = monitor.scale_factor();
        let area = monitor.work_area().size.to_logical::<f64>(scale);
        let _ = window.set_zoom(zoom_for(area.width, area.height, scale));
    }
}

/// Settings, Window: the player chose to open the app in full screen (`window_fullscreen`).
fn opens_fullscreen(app: &tauri::App) -> bool {
    app.try_state::<db::Database>()
        .and_then(|db| db::settings::all(&db).ok())
        .is_some_and(|rows| rows.get("window_fullscreen").is_some_and(|v| v == "on"))
}

/// Full screen on or off now (Settings), or the other way from the window's own state when `on` is
/// absent (F11): the window manager or a video's full screen may have changed it meanwhile.
#[tauri::command]
fn window_fullscreen(window: tauri::WebviewWindow, on: Option<bool>) -> Result<(), String> {
    let on = match on {
        Some(on) => on,
        None => !window.is_fullscreen().map_err(|e| e.to_string())?,
    };
    window.set_fullscreen(on).map_err(|e| e.to_string())
}

/// Opens maximized where the opening size would not fit the screen, so no edge is cut off (also
/// once the player leaves full screen), then in full screen when the player chose it. The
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
    if opens_fullscreen(app) {
        let _ = window.set_fullscreen(true);
    }
    apply_zoom(&window);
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
        .plugin(tauri_plugin_dialog::init())
        .manage(session)
        .manage(video::VideoServer::default())
        .manage(books::Dropped::default())
        // Resized also follows a move to a screen of another scale.
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::DragDrop(drop) = event {
                books::on_drag_drop(window.app_handle(), drop);
            }
            if matches!(
                event,
                tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged { .. }
            ) && let Some(webview) = window.app_handle().get_webview_window(window.label())
            {
                apply_zoom(&webview);
            }
        })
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
            auth::commands::auth_delete_account,
            auth::commands::auth_gateway_url,
            db::commands::profile_get,
            db::commands::local_data_wipe,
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
            db::commands::learn_progress_list,
            db::commands::learn_progress_save,
            db::commands::learn_videos_list,
            db::commands::learn_video_save,
            db::commands::learn_video_remove,
            db::commands::learn_books_list,
            db::commands::learn_book_save,
            db::commands::learn_book_remove,
            books::book_pick,
            books::book_bytes,
            books::book_take_dropped,
            video::video_player_url,
            video::video_open,
            window_fullscreen,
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
    use super::{overflows, zoom_for};

    #[test]
    fn small_scaled_screens_zoom_to_their_100_percent_size() {
        assert_eq!(zoom_for(1920.0, 1032.0, 1.0), 1.0); // 1080p at 100%
        assert_eq!(zoom_for(1366.0, 728.0, 1.0), 1.0); // 1366x768 at 100%: pageSize.ts
        assert_eq!(zoom_for(2048.0, 1113.0, 1.25), 1.0); // 1440p at 125%: room enough
        assert_eq!(zoom_for(1920.0, 1056.0, 2.0), 1.0); // 4K at 200%
        // 1080p at 125, 150, 175%: about the size it prints at 100%, and 1600 wide or more
        for (width, height, scale) in [
            (1536.0, 824.0, 1.25),
            (1280.0, 672.0, 1.5),
            (1097.0, 576.0, 1.75),
        ] {
            let zoom = zoom_for(width, height, scale);
            assert!((0.95..=1.0).contains(&(zoom * scale)), "{scale}: {zoom}");
            assert!(width / zoom >= 1600.0, "{scale}: {}", width / zoom);
        }
        assert!((zoom_for(800.0, 400.0, 1.5) * 1.5 - 0.85).abs() < 1e-9); // the floor
    }

    #[test]
    fn small_or_scaled_screens_open_maximized() {
        assert!(overflows(1280.0, 680.0)); // 1080p at 150%, taskbar below
        assert!(overflows(1536.0, 824.0)); // 1080p at 125%
        assert!(overflows(1366.0, 728.0)); // a common laptop
        assert!(!overflows(1920.0, 1040.0)); // 1080p at 100%
        assert!(!overflows(2560.0, 1400.0));
    }
}
