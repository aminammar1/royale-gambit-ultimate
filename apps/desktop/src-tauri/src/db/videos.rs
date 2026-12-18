//! Learn's YouTube mode (v1.4): each video opened, on this computer only. Only the video's id,
//! its title and channel as YouTube gave them, the place in it, the board beside it and the
//! player's moments are kept; never the video.

use rusqlite::params;
use serde::{Deserialize, Serialize};

use super::{Database, DbError, Result};
use crate::video::is_video_id;

const MAX_TEXT: usize = 300;
const MAX_NOTE: usize = 500;
const MAX_PGN: usize = 64 * 1024;
const MAX_PLY: i64 = 2000;
const MAX_MOMENTS: usize = 500;
/// A week, in seconds: no place in a video is further. A live stream counts from its start, so a
/// stream live for months has places past it and has no bound but this one, a century.
const MAX_SECONDS: f64 = 7.0 * 24.0 * 3600.0;
const MAX_LIVE_SECONDS: f64 = 100.0 * 365.0 * 24.0 * 3600.0;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Moment {
    /// Seconds into the video.
    pub t: f64,
    pub note: String,
    /// The board at the moment: a game and the move shown.
    pub pgn: String,
    pub ply: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    /// YouTube's id, eleven characters.
    pub id: String,
    pub title: String,
    pub channel: String,
    pub live: bool,
    /// The place in the video, in seconds.
    pub at: f64,
    pub pgn: String,
    pub ply: i64,
    pub moments: Vec<Moment>,
    #[serde(default)]
    pub updated_at: i64,
}

fn invalid(field: &str, message: &str) -> DbError {
    DbError::Invalid {
        field: field.into(),
        message: message.into(),
    }
}

fn seconds_ok(t: f64, live: bool) -> bool {
    let max = if live { MAX_LIVE_SECONDS } else { MAX_SECONDS };
    t.is_finite() && (0.0..=max).contains(&t)
}

fn board_ok(pgn: &str, ply: i64) -> bool {
    pgn.len() <= MAX_PGN && (0..=MAX_PLY).contains(&ply)
}

fn checked(v: &Video) -> Result<()> {
    if !is_video_id(&v.id) {
        return Err(invalid("id", "not a YouTube video id"));
    }
    if v.title.chars().count() > MAX_TEXT || v.channel.chars().count() > MAX_TEXT {
        return Err(invalid("title", "too long"));
    }
    if !seconds_ok(v.at, v.live) {
        return Err(invalid("at", "not a place in a video"));
    }
    if !board_ok(&v.pgn, v.ply) {
        return Err(invalid("pgn", "not a board this page keeps"));
    }
    if v.moments.len() > MAX_MOMENTS {
        return Err(invalid("moments", "too many"));
    }
    for m in &v.moments {
        if !seconds_ok(m.t, v.live) || m.note.chars().count() > MAX_NOTE || !board_ok(&m.pgn, m.ply)
        {
            return Err(invalid("moments", "a moment this page cannot keep"));
        }
    }
    Ok(())
}

/// Every video opened on this computer, the most recent first.
pub fn list(db: &Database) -> Result<Vec<Video>> {
    let conn = db.conn()?;
    let mut stmt = conn.prepare(
        "SELECT id, title, channel, live, at, pgn, ply, moments, updated_at
         FROM learn_videos ORDER BY updated_at DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        let moments: String = r.get(7)?;
        Ok(Video {
            id: r.get(0)?,
            title: r.get(1)?,
            channel: r.get(2)?,
            live: r.get(3)?,
            at: r.get(4)?,
            pgn: r.get(5)?,
            ply: r.get(6)?,
            // Written by `save` only; a row that no longer reads keeps its place, not its moments.
            moments: serde_json::from_str(&moments).unwrap_or_default(),
            updated_at: r.get(8)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Stores a video's place, board and moments, stamped `now` (milliseconds).
pub fn save(db: &Database, v: &Video, now: i64) -> Result<()> {
    checked(v)?;
    let moments =
        serde_json::to_string(&v.moments).map_err(|err| invalid("moments", &err.to_string()))?;
    db.conn()?.execute(
        "INSERT INTO learn_videos (id, title, channel, live, at, pgn, ply, moments, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, channel = excluded.channel,
           live = excluded.live, at = excluded.at, pgn = excluded.pgn, ply = excluded.ply,
           moments = excluded.moments, updated_at = excluded.updated_at",
        params![
            v.id, v.title, v.channel, v.live, v.at, v.pgn, v.ply, moments, now
        ],
    )?;
    Ok(())
}

pub fn remove(db: &Database, id: &str) -> Result<()> {
    db.conn()?
        .execute("DELETE FROM learn_videos WHERE id = ?1", params![id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn video(id: &str, at: f64) -> Video {
        Video {
            id: id.into(),
            title: "The Italian".into(),
            channel: "A channel".into(),
            live: false,
            at,
            pgn: "1. e4 e5 *".into(),
            ply: 2,
            moments: vec![Moment {
                t: 12.5,
                note: "The centre".into(),
                pgn: "1. e4 *".into(),
                ply: 1,
            }],
            updated_at: 0,
        }
    }

    #[test]
    fn videos_are_kept_with_their_moments_newest_first() {
        let db = Database::in_memory();
        save(&db, &video("dQw4w9WgXcQ", 10.0), 1).unwrap();
        save(&db, &video("aaaaaaaaaaa", 0.0), 2).unwrap();
        let mut again = video("dQw4w9WgXcQ", 61.5);
        again.moments.clear();
        save(&db, &again, 3).unwrap();
        let all = list(&db).unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(
            (all[0].id.as_str(), all[0].at, all[0].updated_at),
            ("dQw4w9WgXcQ", 61.5, 3)
        );
        assert!(all[0].moments.is_empty());
        assert_eq!(all[1].moments[0].note, "The centre");
        remove(&db, "aaaaaaaaaaa").unwrap();
        assert_eq!(list(&db).unwrap().len(), 1);
    }

    #[test]
    fn bad_videos_are_refused() {
        let db = Database::in_memory();
        let mut bad = vec![
            video("short", 0.0),
            video("dQw4w9WgXcQ", -1.0),
            video("dQw4w9WgXcQ", f64::NAN),
        ];
        let mut long = video("dQw4w9WgXcQ", 0.0);
        long.title = "x".repeat(301);
        bad.push(long);
        let mut ply = video("dQw4w9WgXcQ", 0.0);
        ply.moments[0].ply = -1;
        bad.push(ply);
        for v in bad {
            assert!(
                matches!(save(&db, &v, 1), Err(DbError::Invalid { .. })),
                "{v:?}"
            );
        }
        assert!(list(&db).unwrap().is_empty());
    }

    #[test]
    fn a_stream_live_for_months_keeps_its_place() {
        let db = Database::in_memory();
        let months = 90.0 * 24.0 * 3600.0;
        let mut live = video("dQw4w9WgXcQ", months);
        live.moments[0].t = months;
        assert!(matches!(save(&db, &live, 1), Err(DbError::Invalid { .. })));
        live.live = true;
        save(&db, &live, 1).unwrap();
        assert_eq!(list(&db).unwrap()[0].at, months);
    }
}
