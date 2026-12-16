//! Learn's Books (v1.4): the player's own PDFs, on this computer only. The store keeps where each
//! file is (set only by the system file picker, never by the web layer, which names a book by id),
//! the page left at and the boards saved with pages; never the book itself.

use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};

use super::{Database, DbError, Result};

const MAX_TEXT: usize = 300;
const MAX_NOTE: usize = 500;
const MAX_PGN: usize = 64 * 1024;
const MAX_PLY: i64 = 2000;
const MAX_PAGE: i64 = 100_000;
const MAX_POSITIONS: usize = 2000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Position {
    pub page: i64,
    pub note: String,
    pub pgn: String,
    pub ply: i64,
}

/// A book as the web layer sees it: no path.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Book {
    pub id: i64,
    /// The file's name, as "endgame-notes.pdf".
    pub name: String,
    /// The title the PDF gives, once read; empty until then.
    pub title: String,
    pub pages: i64,
    /// The page left at, from 1.
    pub page: i64,
    pub positions: Vec<Position>,
    #[serde(default)]
    pub updated_at: i64,
}

fn invalid(field: &str, message: &str) -> DbError {
    DbError::Invalid {
        field: field.into(),
        message: message.into(),
    }
}

fn checked(b: &Book) -> Result<()> {
    if b.title.chars().count() > MAX_TEXT {
        return Err(invalid("title", "too long"));
    }
    if !(0..=MAX_PAGE).contains(&b.pages) || !(1..=MAX_PAGE).contains(&b.page) {
        return Err(invalid("page", "not a page of a book"));
    }
    if b.positions.len() > MAX_POSITIONS {
        return Err(invalid("positions", "too many"));
    }
    for p in &b.positions {
        let ok = (1..=MAX_PAGE).contains(&p.page)
            && p.note.chars().count() <= MAX_NOTE
            && p.pgn.len() <= MAX_PGN
            && (0..=MAX_PLY).contains(&p.ply);
        if !ok {
            return Err(invalid("positions", "a position this page cannot keep"));
        }
    }
    Ok(())
}

const COLUMNS: &str = "id, name, title, pages, page, positions, updated_at";

fn row(r: &rusqlite::Row<'_>) -> rusqlite::Result<Book> {
    let positions: String = r.get(5)?;
    Ok(Book {
        id: r.get(0)?,
        name: r.get(1)?,
        title: r.get(2)?,
        pages: r.get(3)?,
        page: r.get(4)?,
        // Written by `save` only; a row that no longer reads keeps its page, not its boards.
        positions: serde_json::from_str(&positions).unwrap_or_default(),
        updated_at: r.get(6)?,
    })
}

/// Every book opened on this computer, the most recent first.
pub fn list(db: &Database) -> Result<Vec<Book>> {
    let conn = db.conn()?;
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM learn_books ORDER BY updated_at DESC"
    ))?;
    let rows = stmt.query_map([], row)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Files the book at `path` (picked by the player), or finds it when it is already there.
pub fn add(db: &Database, path: &str, name: &str, now: i64) -> Result<Book> {
    let conn = db.conn()?;
    conn.execute(
        "INSERT INTO learn_books (path, name, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(path) DO UPDATE SET updated_at = excluded.updated_at",
        params![path, name, now],
    )?;
    Ok(conn.query_row(
        &format!("SELECT {COLUMNS} FROM learn_books WHERE path = ?1"),
        params![path],
        row,
    )?)
}

/// Where the book's file is; None for an id this computer does not hold.
pub fn path_of(db: &Database, id: i64) -> Result<Option<String>> {
    Ok(db
        .conn()?
        .query_row(
            "SELECT path FROM learn_books WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .optional()?)
}

/// Stores the title, page count, page and positions of a book already filed; never its path.
pub fn save(db: &Database, b: &Book, now: i64) -> Result<()> {
    checked(b)?;
    let positions = serde_json::to_string(&b.positions)
        .map_err(|err| invalid("positions", &err.to_string()))?;
    let changed = db.conn()?.execute(
        "UPDATE learn_books SET title = ?2, pages = ?3, page = ?4, positions = ?5, updated_at = ?6
         WHERE id = ?1",
        params![b.id, b.title, b.pages, b.page, positions, now],
    )?;
    if changed == 0 {
        return Err(invalid("id", "no such book on this computer"));
    }
    Ok(())
}

/// Forgets a book; the file itself is left where it is.
pub fn remove(db: &Database, id: i64) -> Result<()> {
    db.conn()?
        .execute("DELETE FROM learn_books WHERE id = ?1", params![id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_book_is_filed_once_and_keeps_its_page_and_positions() {
        let db = Database::in_memory();
        let a = add(&db, "/books/endgames.pdf", "endgames.pdf", 1).unwrap();
        let again = add(&db, "/books/endgames.pdf", "endgames.pdf", 2).unwrap();
        assert_eq!(a.id, again.id);
        assert_eq!((again.page, again.pages), (1, 0));
        let mut b = again.clone();
        b.title = "Endgames".into();
        b.pages = 212;
        b.page = 47;
        b.positions = vec![Position {
            page: 47,
            note: "Diagram 21".into(),
            pgn: "*".into(),
            ply: 0,
        }];
        save(&db, &b, 3).unwrap();
        let all = list(&db).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(
            (all[0].page, all[0].positions[0].note.as_str()),
            (47, "Diagram 21")
        );
        assert_eq!(
            path_of(&db, a.id).unwrap().as_deref(),
            Some("/books/endgames.pdf")
        );
        remove(&db, a.id).unwrap();
        assert_eq!(path_of(&db, a.id).unwrap(), None);
    }

    #[test]
    fn bad_saves_are_refused_and_no_book_is_made_by_a_save() {
        let db = Database::in_memory();
        let b = add(&db, "/b.pdf", "b.pdf", 1).unwrap();
        let mut page0 = b.clone();
        page0.page = 0;
        let mut ghost = b.clone();
        ghost.id = 999;
        let mut bad_pos = b.clone();
        bad_pos.positions = vec![Position {
            page: 0,
            note: String::new(),
            pgn: String::new(),
            ply: 0,
        }];
        for x in [page0, ghost, bad_pos] {
            assert!(
                matches!(save(&db, &x, 2), Err(DbError::Invalid { .. })),
                "{x:?}"
            );
        }
        assert_eq!(list(&db).unwrap().len(), 1);
    }
}
