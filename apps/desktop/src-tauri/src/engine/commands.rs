//! The web layer's door to the local engine.

use tauri::State;
use tauri::ipc::Channel;

use super::Engine;
use super::manager::{EngineEvent, Request};

/// Starts a search in place of any running one; its events stream on `on_event`. Answers the
/// search's id, for `engine_stop`.
#[tauri::command]
pub fn engine_analyse(
    engine: State<'_, Engine>,
    request: Request,
    on_event: Channel<EngineEvent>,
) -> Result<u64, String> {
    engine.analyse(
        request,
        Box::new(move |event| {
            let _ = on_event.send(event);
        }),
    )
}

#[tauri::command]
pub fn engine_stop(engine: State<'_, Engine>, id: u64) {
    engine.stop(id);
}
