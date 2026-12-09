//! The local engine (ADR-05): Stockfish bundled with the app, reached by the web layer only
//! through `commands`, via `src/engine/` in TypeScript.

pub mod commands;
pub mod manager;
pub mod uci;

pub use manager::{Engine, bundled_binary};

use serde::Deserialize;

/// Which engine a search runs on: the Analysis page's, or the one grading the game's moves
/// (live accuracy), so neither search stops the other.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Slot {
    Analysis,
    Grading,
}

pub struct Engines {
    analysis: Engine,
    grading: Engine,
}

impl Engines {
    pub fn start() -> Self {
        Self {
            analysis: Engine::start(bundled_binary()),
            grading: Engine::start(bundled_binary()),
        }
    }

    pub fn get(&self, slot: Slot) -> &Engine {
        match slot {
            Slot::Analysis => &self.analysis,
            Slot::Grading => &self.grading,
        }
    }

    pub async fn shutdown(&self) {
        tokio::join!(self.analysis.shutdown(), self.grading.shutdown());
    }
}
