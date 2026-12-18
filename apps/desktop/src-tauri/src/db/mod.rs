//! The app's local store: SQLite in the app data folder, owned by the Rust core. Local
//! actions write here first (ARCHITECTURE § Local data); the web layer reaches it only
//! through the commands in `commands`, via `src/db/` on the TypeScript side.

pub mod books;
pub mod commands;
pub mod games;
pub mod learn;
pub mod players;
pub mod profile;
pub mod settings;
pub mod videos;

use std::path::Path;
use std::sync::{Mutex, MutexGuard};

use rusqlite::Connection;
use rusqlite_migration::{M, Migrations};
use serde::Serialize;

/// Append only: a shipped migration is never edited, the next change is a new entry.
const MIGRATIONS: &[M<'static>] = &[
    M::up(include_str!("migrations/0001_profile.sql")),
    M::up(include_str!("migrations/0002_card_owner.sql")),
    M::up(include_str!("migrations/0003_card_owner_label.sql")),
    M::up(include_str!("migrations/0004_card_synced.sql")),
    M::up(include_str!("migrations/0005_settings.sql")),
    M::up(include_str!("migrations/0006_local_games.sql")),
    M::up(include_str!("migrations/0007_local_players.sql")),
    M::up(include_str!("migrations/0008_player_avatar.sql")),
    M::up(include_str!("migrations/0009_local_game_bot.sql")),
    M::up(include_str!("migrations/0010_learn_progress.sql")),
    M::up(include_str!("migrations/0011_learn_videos.sql")),
    M::up(include_str!("migrations/0012_learn_books.sql")),
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, thiserror::Error)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum DbError {
    /// The player's input breaks a rule; `field` says which box to mark.
    #[error("{field}: {message}")]
    Invalid { field: String, message: String },
    #[error("this machine already holds a player card")]
    AlreadyRegistered,
    #[error("local storage failed: {message}")]
    Storage { message: String },
}

impl From<rusqlite::Error> for DbError {
    fn from(err: rusqlite::Error) -> Self {
        Self::Storage {
            message: err.to_string(),
        }
    }
}

pub type Result<T> = std::result::Result<T, DbError>;

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    /// Opens (or creates) the database file and brings its schema up to date.
    pub fn open(path: &Path) -> Result<Self> {
        Self::migrated(Connection::open(path)?)
    }

    #[cfg(test)]
    pub fn in_memory() -> Self {
        Self::migrated(Connection::open_in_memory().expect("in-memory sqlite")).expect("migrations")
    }

    fn migrated(mut conn: Connection) -> Result<Self> {
        // WAL keeps a read from waiting on a write once games land here too.
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        Migrations::from_slice(MIGRATIONS)
            .to_latest(&mut conn)
            .map_err(|err| DbError::Storage {
                message: format!("could not migrate the local database: {err}"),
            })?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    /// Empties every table: the card, settings, local games and players, Learn's progress,
    /// videos and books, so the next start is a first run. The schema stays; VACUUM rewrites
    /// the file so the deleted rows do not linger in its free pages.
    pub fn wipe(&self) -> Result<()> {
        let mut conn = self.conn()?;
        let tables: Vec<String> = conn
            .prepare(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
            )?
            .query_map([], |row| row.get(0))?
            .collect::<std::result::Result<_, _>>()?;
        conn.pragma_update(None, "foreign_keys", "OFF")?;
        let emptied = (|| {
            let tx = conn.transaction()?;
            for table in &tables {
                tx.execute(
                    &format!("DELETE FROM \"{}\"", table.replace('"', "\"\"")),
                    [],
                )?;
            }
            tx.commit()
        })();
        conn.pragma_update(None, "foreign_keys", "ON")?;
        emptied?;
        conn.execute_batch("VACUUM")?;
        Ok(())
    }

    pub(crate) fn conn(&self) -> Result<MutexGuard<'_, Connection>> {
        self.conn.lock().map_err(|_| DbError::Storage {
            message: "the local database lock was poisoned".into(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wipe_leaves_every_table_empty_and_the_schema_whole() {
        let db = Database::in_memory();
        super::settings::set(&db, "coach_name", "Sir Hop").expect("setting");
        super::profile::register(&db, "kingside_tal", "FR").expect("card");
        db.wipe().expect("wiped");
        let conn = db.conn().expect("conn");
        let tables: Vec<String> = conn
            .prepare(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
            )
            .expect("tables")
            .query_map([], |row| row.get(0))
            .expect("rows")
            .collect::<std::result::Result<_, _>>()
            .expect("names");
        assert!(tables.len() >= 8, "{tables:?}");
        for table in tables {
            let n: i64 = conn
                .query_row(&format!("SELECT count(*) FROM \"{table}\""), [], |r| {
                    r.get(0)
                })
                .expect("count");
            assert_eq!(n, 0, "{table} kept {n} rows");
        }
        drop(conn);
        // Still usable: a first run again.
        super::profile::register(&db, "fresh_start", "MA").expect("a new card");
    }

    #[test]
    fn migrations_are_valid() {
        assert!(Migrations::from_slice(MIGRATIONS).validate().is_ok());
    }
}
