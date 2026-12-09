//! The web layer's door to the local engine.

use tauri::State;
use tauri::ipc::Channel;

use super::manager::{EngineEvent, Request};
use super::{Engines, Slot};

/// Starts a search on `slot`'s engine in place of any running one; its events stream on
/// `on_event`. Answers the search's id, for `engine_stop`.
#[tauri::command]
pub fn engine_analyse(
    engines: State<'_, Engines>,
    slot: Slot,
    request: Request,
    on_event: Channel<EngineEvent>,
) -> Result<u64, String> {
    engines.get(slot).analyse(
        request,
        Box::new(move |event| {
            let _ = on_event.send(event);
        }),
    )
}

#[tauri::command]
pub fn engine_stop(engines: State<'_, Engines>, slot: Slot, id: u64) {
    engines.get(slot).stop(id);
}
