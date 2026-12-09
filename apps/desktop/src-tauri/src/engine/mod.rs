//! The local engine (ADR-05): Stockfish bundled with the app, reached by the web layer only
//! through `commands`, via `src/engine/` in TypeScript.

pub mod commands;
pub mod manager;
pub mod uci;

pub use manager::{Engine, bundled_binary};
