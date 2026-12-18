//! Learn's progress through the Path (v1.4): one row per lesson opened, on this computer only.
//! The lessons themselves ship with the app (`src/features/learn/course`), so only ids, a
//! position and the puzzles' marks are stored, each checked before it is written.

use rusqlite::params;
use serde::{Deserialize, Serialize};

use super::{Database, DbError, Result};

/// No lesson has this many steps and puzzles; a larger `at` is a bug or a forged call.
const MAX_AT: i64 = 200;
const MAX_PUZZLES: usize = 32;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LessonProgress {
    /// The lesson's id, as "forks".
    pub lesson: String,
    /// The step or puzzle shown: the steps first, then the puzzles.
    pub at: i64,
    /// One mark per puzzle: '.' not yet, 'f' at the first try, 's' solved later.
    pub solved: String,
    pub done: bool,
    /// When it last changed, in milliseconds; the newest is the one to continue.
    #[serde(default)]
    pub updated_at: i64,
}

fn invalid(field: &str, message: &str) -> DbError {
    DbError::Invalid {
        field: field.into(),
        message: message.into(),
    }
}

fn checked(p: &LessonProgress) -> Result<()> {
    let id_ok = !p.lesson.is_empty()
        && p.lesson.len() <= 40
        && p.lesson
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    if !id_ok {
        return Err(invalid("lesson", "not a lesson of the Path"));
    }
    if !(0..=MAX_AT).contains(&p.at) {
        return Err(invalid("at", "out of the lesson"));
    }
    if p.solved.len() > MAX_PUZZLES || !p.solved.bytes().all(|b| matches!(b, b'.' | b'f' | b's')) {
        return Err(invalid("solved", "one mark per puzzle: '.', 'f' or 's'"));
    }
    Ok(())
}

/// Every lesson opened on this computer, the most recent first.
pub fn list(db: &Database) -> Result<Vec<LessonProgress>> {
    let conn = db.conn()?;
    let mut stmt = conn.prepare(
        "SELECT lesson, at, solved, done, updated_at FROM learn_progress ORDER BY updated_at DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(LessonProgress {
            lesson: r.get(0)?,
            at: r.get(1)?,
            solved: r.get(2)?,
            done: r.get(3)?,
            updated_at: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Stores where the player is in a lesson, stamped `now` (milliseconds).
pub fn save(db: &Database, p: &LessonProgress, now: i64) -> Result<()> {
    checked(p)?;
    db.conn()?.execute(
        "INSERT INTO learn_progress (lesson, at, solved, done, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(lesson) DO UPDATE SET at = excluded.at, solved = excluded.solved,
           done = excluded.done, updated_at = excluded.updated_at",
        params![p.lesson, p.at, p.solved, p.done, now],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn progress(lesson: &str, at: i64, solved: &str) -> LessonProgress {
        LessonProgress {
            lesson: lesson.into(),
            at,
            solved: solved.into(),
            done: false,
            updated_at: 0,
        }
    }

    #[test]
    fn progress_is_kept_and_the_newest_comes_first() {
        let db = Database::in_memory();
        save(&db, &progress("forks", 2, "....."), 10).unwrap();
        save(&db, &progress("pins", 0, "..."), 20).unwrap();
        save(&db, &progress("forks", 5, "fs..."), 30).unwrap();
        let all = list(&db).unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(
            (all[0].lesson.as_str(), all[0].at, all[0].updated_at),
            ("forks", 5, 30)
        );
        assert_eq!(all[0].solved, "fs...");
        assert_eq!(all[1].lesson, "pins");
    }

    #[test]
    fn bad_progress_is_refused() {
        let db = Database::in_memory();
        for p in [
            progress("Forks", 0, ""),
            progress("", 0, ""),
            progress("forks", -1, ""),
            progress("forks", 201, ""),
            progress("forks", 0, "fx"),
            progress("forks", 0, &".".repeat(33)),
        ] {
            assert!(
                matches!(save(&db, &p, 1), Err(DbError::Invalid { .. })),
                "{p:?}"
            );
        }
        assert!(list(&db).unwrap().is_empty());
    }
}
