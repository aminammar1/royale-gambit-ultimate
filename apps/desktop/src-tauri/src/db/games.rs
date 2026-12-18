//! Games played on this computer (Play), saved when they end. What the web layer sends is
//! checked here before it is written: known results and endings, a sane size, a PGN time control.

use rusqlite::params;
use serde::{Deserialize, Serialize};

use super::players::{MAX_RATING, MIN_RATING};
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
    /// The players at each side, from `local_players`; none for a guest.
    #[serde(default)]
    pub white_id: Option<i64>,
    #[serde(default)]
    pub black_id: Option<i64>,
    /// A rated game: how far each rating moves, added to the stored rating with the game. A
    /// change, not a new rating, so a game started before the last one's save landed cannot undo it.
    #[serde(default)]
    pub rating_change: Option<RatingChange>,
    /// The champion bot at one side (M10), as "fischer-kid"; such a game is never rated.
    #[serde(default)]
    pub bot: Option<String>,
}

/// A bot's id: a champion's name in lower case, then "-kid" or "-peak".
fn is_bot_id(id: &str) -> bool {
    id.len() <= 32
        && id.rsplit_once('-').is_some_and(|(name, version)| {
            !name.is_empty()
                && name.bytes().all(|b| b.is_ascii_lowercase())
                && matches!(version, "kid" | "peak")
        })
}

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct RatingChange {
    pub white: i64,
    pub black: i64,
}

/// More than any one game can move a rating (K is at most 40).
const MAX_CHANGE: i64 = 40;

fn invalid(field: &str, message: &str) -> DbError {
    DbError::Invalid {
        field: field.into(),
        message: message.into(),
    }
}

fn is_time_control(tc: &str) -> bool {
    let digits = |s: &str| !s.is_empty() && s.len() <= 6 && s.bytes().all(|b| b.is_ascii_digit());
    tc == "-"
        || tc
            .split_once('+')
            .is_some_and(|(base, inc)| digits(base) && digits(inc))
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
    if let Some(bot) = &game.bot {
        if !is_bot_id(bot) {
            return Err(invalid("bot", "not a champion bot"));
        }
        if game.rating_change.is_some() {
            return Err(invalid("ratingChange", "a game against a bot is not rated"));
        }
    }
    let rated = match (game.rating_change, game.white_id, game.black_id) {
        (None, ..) => None,
        (Some(r), Some(w), Some(b)) if w != b => {
            if r.white.abs() > MAX_CHANGE || r.black.abs() > MAX_CHANGE {
                return Err(invalid(
                    "ratingChange",
                    "more than one game can move a rating",
                ));
            }
            Some([(w, r.white), (b, r.black)])
        }
        _ => {
            return Err(invalid(
                "ratingChange",
                "a rated game needs two different players",
            ));
        }
    };
    let mut conn = db.conn()?;
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO local_games (pgn, result, reason, time_control, played_at, white_id, black_id, bot)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            game.pgn,
            game.result,
            game.reason,
            game.time_control,
            game.played_at,
            game.white_id,
            game.black_id,
            game.bot
        ],
    )?;
    let id = tx.last_insert_rowid();
    for (player, change) in rated.into_iter().flatten() {
        let n = tx.execute(
            "UPDATE local_players SET rating = MIN(?3, MAX(?2, rating + ?1)), games = games + 1 WHERE id = ?4",
            params![change, MIN_RATING, MAX_RATING, player],
        )?;
        // A player removed during the game: the game is not saved half-rated.
        if n == 0 {
            return Err(invalid(
                "ratingChange",
                "a player of this game is no longer here",
            ));
        }
    }
    tx.commit()?;
    Ok(id)
}

/// A stored game, with the names of its players as they are now (none for a guest or a removed
/// player).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalGame {
    pub id: i64,
    pub pgn: String,
    pub result: String,
    pub reason: String,
    pub time_control: String,
    pub played_at: i64,
    pub white: Option<String>,
    pub black: Option<String>,
}

/// More than a profile ever shows; the newest are kept.
const MAX_LISTED: i64 = 1000;

/// The games where `name` (case ignored) sat at one side, newest first: the player's own games for
/// the Profile and Home pages.
pub fn list_of(db: &Database, name: &str) -> Result<Vec<LocalGame>> {
    let conn = db.conn()?;
    let mut stmt = conn.prepare(
        "SELECT g.id, g.pgn, g.result, g.reason, g.time_control, g.played_at, w.name, b.name
         FROM local_games g
         LEFT JOIN local_players w ON w.id = g.white_id
         LEFT JOIN local_players b ON b.id = g.black_id
         WHERE w.name = ?1 COLLATE NOCASE OR b.name = ?1 COLLATE NOCASE
         ORDER BY g.played_at DESC, g.id DESC
         LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![name.trim(), MAX_LISTED], |r| {
        Ok(LocalGame {
            id: r.get(0)?,
            pgn: r.get(1)?,
            result: r.get(2)?,
            reason: r.get(3)?,
            time_control: r.get(4)?,
            played_at: r.get(5)?,
            white: r.get(6)?,
            black: r.get(7)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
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
            white_id: None,
            black_id: None,
            rating_change: None,
            bot: None,
        }
    }

    #[test]
    fn a_rated_game_moves_both_ratings_with_it_or_not_at_all() {
        use crate::db::players::{self, PlayerInput};
        let db = Database::in_memory();
        let add = |name: &str| {
            players::add(
                &db,
                &PlayerInput {
                    name: name.into(),
                    rating: 1500,
                    avatar: None,
                },
                1,
            )
            .unwrap()
            .id
        };
        let (w, b) = (add("Amine"), add("Zoé"));
        let rated = NewGame {
            white_id: Some(w),
            black_id: Some(b),
            rating_change: Some(RatingChange {
                white: 16,
                black: -16,
            }),
            ..scholars_mate()
        };
        save(&db, &rated).unwrap();
        let ratings = |db: &Database| {
            players::list(db)
                .unwrap()
                .into_iter()
                .map(|p| (p.rating, p.games))
                .collect::<Vec<_>>()
        };
        assert_eq!(ratings(&db), [(1516, 1), (1484, 1)]);

        // A second game started from the old ratings still adds to the new ones.
        let rematch = NewGame {
            rating_change: Some(RatingChange {
                white: -16,
                black: 16,
            }),
            ..rated.clone()
        };
        save(&db, &rematch).unwrap();
        assert_eq!(ratings(&db), [(1500, 2), (1500, 2)]);
        let wild = NewGame {
            rating_change: Some(RatingChange {
                white: 400,
                black: -400,
            }),
            ..rated.clone()
        };
        assert!(
            matches!(save(&db, &wild), Err(DbError::Invalid { field, .. }) if field == "ratingChange")
        );

        // One player gone: nothing is written, not even the game.
        players::remove(&db, b).unwrap();
        assert!(save(&db, &rated).is_err());
        assert_eq!(ratings(&db), [(1500, 2)]);
        let games: i64 = db
            .conn()
            .unwrap()
            .query_row("SELECT COUNT(*) FROM local_games", [], |r| r.get(0))
            .unwrap();
        assert_eq!(games, 2);

        // A rated game needs two players.
        let alone = NewGame {
            black_id: None,
            ..rated
        };
        assert!(
            matches!(save(&db, &alone), Err(DbError::Invalid { field, .. }) if field == "ratingChange")
        );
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
    fn a_players_games_are_listed_newest_first_and_no_one_elses() {
        use crate::db::players::{self, PlayerInput};
        let db = Database::in_memory();
        let add = |name: &str| {
            players::add(
                &db,
                &PlayerInput {
                    name: name.into(),
                    rating: 1500,
                    avatar: None,
                },
                1,
            )
            .unwrap()
            .id
        };
        let (amine, zoe, guest) = (add("Amine"), add("Zoé"), add("Guest"));
        let game = |w: i64, b: i64, at: i64| NewGame {
            white_id: Some(w),
            black_id: Some(b),
            played_at: at,
            ..scholars_mate()
        };
        save(&db, &game(amine, zoe, 1_000)).unwrap();
        save(&db, &game(zoe, guest, 2_000)).unwrap();
        save(&db, &game(zoe, amine, 3_000)).unwrap();
        save(&db, &scholars_mate()).unwrap(); // no players at all

        let mine = list_of(&db, " amine ").unwrap();
        let seen: Vec<_> = mine
            .iter()
            .map(|g| (g.played_at, g.white.as_deref(), g.black.as_deref()))
            .collect();
        assert_eq!(
            seen,
            [
                (3_000, Some("Zoé"), Some("Amine")),
                (1_000, Some("Amine"), Some("Zoé"))
            ]
        );
        assert!(list_of(&db, "nobody").unwrap().is_empty());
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
                ..base.clone()
            },
            "playedAt",
        );
        for bot in [
            "Fischer-kid",
            "fischer",
            "fischer-old",
            "-kid",
            "fischer-kid; DROP TABLE",
        ] {
            refused(
                NewGame {
                    bot: Some(bot.into()),
                    ..base.clone()
                },
                "bot",
            );
        }
    }

    #[test]
    fn a_game_against_a_bot_keeps_the_bot_and_is_never_rated() {
        let db = Database::in_memory();
        let id = save(
            &db,
            &NewGame {
                bot: Some("fischer-kid".into()),
                ..scholars_mate()
            },
        )
        .unwrap();
        let bot: Option<String> = db
            .conn()
            .unwrap()
            .query_row("SELECT bot FROM local_games WHERE id = ?1", [id], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(bot.as_deref(), Some("fischer-kid"));
        let rated = NewGame {
            bot: Some("carlsen-peak".into()),
            rating_change: Some(RatingChange {
                white: 5,
                black: -5,
            }),
            ..scholars_mate()
        };
        assert!(
            matches!(save(&db, &rated), Err(DbError::Invalid { field, .. }) if field == "ratingChange")
        );
    }
}
