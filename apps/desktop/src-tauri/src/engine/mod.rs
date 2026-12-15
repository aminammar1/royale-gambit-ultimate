//! The local engine (ADR-05): Stockfish bundled with the app, reached by the web layer only
//! through `commands`, via `src/engine/` in TypeScript.

pub mod commands;
pub mod manager;
pub mod uci;

pub use manager::{Engine, bundled_binary};

use serde::Deserialize;

/// Which engine a search runs on: the Analysis page's, the one grading the game's moves (live
/// accuracy), the Review page's when the review server cannot be reached, or the champion bot's
/// (M10), so no search stops another. A process starts only with its first search.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Slot {
    Analysis,
    Grading,
    Review,
    Bot,
}

pub struct Engines {
    analysis: Engine,
    grading: Engine,
    review: Engine,
    bot: Engine,
}

impl Engines {
    pub fn start() -> Self {
        Self {
            analysis: Engine::start(bundled_binary()),
            grading: Engine::start(bundled_binary()),
            review: Engine::start(bundled_binary()),
            bot: Engine::start(bundled_binary()),
        }
    }

    pub fn get(&self, slot: Slot) -> &Engine {
        match slot {
            Slot::Analysis => &self.analysis,
            Slot::Grading => &self.grading,
            Slot::Review => &self.review,
            Slot::Bot => &self.bot,
        }
    }

    pub async fn shutdown(&self) {
        tokio::join!(
            self.analysis.shutdown(),
            self.grading.shutdown(),
            self.review.shutdown(),
            self.bot.shutdown()
        );
    }
}
