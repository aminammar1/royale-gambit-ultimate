//! Games played on this computer (Play), saved when they end. What the web layer sends is
//! checked here before it is written: known results and endings, a sane size, a PGN time control.

use rusqlite::params;
use serde::Deserialize;

use super::{Database, DbError, Result};

const RESULTS: &[&str] = &["1-0", "0-1", "1/2-1/2"];
const REASONS: &[&str] = &[
    "checkmate",
    "stalemate",
    "threefold",
    "fifty-moves",
    "insufficient",
    "timeout",
    "resignation",
    "agreement",
];
/// Far above any real game (a 300-move game with headers is about 4 KB).
const MAX_PGN_BYTES: usize = 256 * 1024;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewGame {
    pub pgn: String,
    pub result: String,
    pub reason: String,
    /// "600+5" or "-", as the PGN `TimeControl` tag writes it.
    pub time_control: String,
    /// Unix milliseconds.
    pub played_at: i64,
}

fn invalid(field: &str, message: &str) -> DbError {
    DbError::Invalid {
        field: field.into(),
        message: message.into(),
    }
}

fn is_time_control(tc: &str) -> bool {
    let digits = |s: &str| !s.is_empty() && s.len() <= 6 && s.bytes().all(|b| b.is_ascii_digit());
    tc == "-" || tc.split_once('+').is_some_and(|(base, inc)| digits(base) && digits(inc))
}

/// Stores a finished game and returns its id.
pub fn save(db: &Database, game: &NewGame) -> Result<i64> {
    if game.pgn.trim().is_empty() {
        return Err(invalid("pgn", "a game needs its moves"));
    }
    if game.pgn.len() > MAX_PGN_BYTES {
        return Err(invalid("pgn", "too long for a game"));
    }
    if !RESULTS.contains(&game.result.as_str()) {
        return Err(invalid("result", "must be 1-0, 0-1 or 1/2-1/2"));
    }
    if !REASONS.contains(&game.reason.as_str()) {
        return Err(invalid("reason", "not a way a game ends"));
    }
    if !is_time_control(&game.time_control) {
        return Err(invalid("timeControl", "must be like 600+5, or -"));
    }
    if game.played_at <= 0 {
        return Err(invalid("playedAt", "must be a time"));
    }
    let conn = db.conn()?;
    conn.execute(
        "INSERT INTO local_games (pgn, result, reason, time_control, played_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            game.pgn,
            game.result,
            game.reason,
            game.time_control,
            game.played_at
        ],
    )?;
    Ok(conn.last_insert_rowid())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scholars_mate() -> NewGame {
        NewGame {
            pgn: "[Result \"1-0\"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0".into(),
            result: "1-0".into(),
            reason: "checkmate".into(),
            time_control: "600+0".into(),
            played_at: 1_796_000_000_000,
        }
    }

    #[test]
    fn a_finished_game_is_stored() {
        let db = Database::in_memory();
        let id = save(&db, &scholars_mate()).unwrap();
        let conn = db.conn().unwrap();
        let (result, reason, tc, synced): (String, String, String, i64) = conn
            .query_row(
                "SELECT result, reason, time_control, synced FROM local_games WHERE id = ?1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .unwrap();
        assert_eq!(
            (result.as_str(), reason.as_str(), tc.as_str(), synced),
            ("1-0", "checkmate", "600+0", 0)
        );
    }

    #[test]
    fn an_untimed_game_is_stored() {
        let db = Database::in_memory();
        let game = NewGame {
            time_control: "-".into(),
            ..scholars_mate()
        };
        assert!(save(&db, &game).is_ok());
    }

    #[test]
    fn what_is_not_a_game_is_refused() {
        let db = Database::in_memory();
        let refused = |g: NewGame, field: &str| {
            assert!(
                matches!(save(&db, &g), Err(DbError::Invalid { field: f, .. }) if f == field),
                "{field}"
            );
        };
        let base = scholars_mate();
        refused(
            NewGame {
                pgn: " ".into(),
                ..base.clone()
            },
            "pgn",
        );
        refused(
            NewGame {
                pgn: "1. e4 ".repeat(50_000),
                ..base.clone()
            },
            "pgn",
        );
        refused(
            NewGame {
                result: "2-0".into(),
                ..base.clone()
            },
            "result",
        );
        refused(
            NewGame {
                reason: "boredom".into(),
                ..base.clone()
            },
            "reason",
        );
        for tc in ["10+0 min", "+5", "600+", "600", ""] {
            refused(
                NewGame {
                    time_control: tc.into(),
                    ..base.clone()
                },
                "timeControl",
            );
        }
        refused(
            NewGame {
                played_at: 0,
                ..base
            },
            "playedAt",
        );
    }
}
