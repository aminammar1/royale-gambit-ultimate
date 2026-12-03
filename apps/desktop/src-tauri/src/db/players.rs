//! The people who play at this computer (Play): a name and a rating each. Ratings change only
//! here (by hand) or with a rated game (`games::save`), in the same transaction as the game.

use rusqlite::{ErrorCode, params};
use serde::{Deserialize, Serialize};

use super::{Database, DbError, Result};

pub const MIN_RATING: i64 = 100;
pub const MAX_RATING: i64 = 3500;
const MAX_NAME_CHARS: usize = 40;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Player {
    pub id: i64,
    pub name: String,
    pub rating: i64,
    /// Rated games played.
    pub games: i64,
    /// The picture's name from the app's set (`src/features/play/avatars.tsx`); none shows initials.
    pub avatar: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerInput {
    pub name: String,
    pub rating: i64,
    #[serde(default)]
    pub avatar: Option<String>,
}

fn invalid(field: &str, message: &str) -> DbError {
    DbError::Invalid {
        field: field.into(),
        message: message.into(),
    }
}

fn check_rating(field: &str, rating: i64) -> Result<()> {
    if (MIN_RATING..=MAX_RATING).contains(&rating) {
        Ok(())
    } else {
        Err(invalid(field, "must be between 100 and 3500"))
    }
}

fn checked(input: &PlayerInput) -> Result<String> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(invalid("name", "a player needs a name"));
    }
    if name.chars().count() > MAX_NAME_CHARS || name.chars().any(char::is_control) {
        return Err(invalid("name", "at most 40 letters, on one line"));
    }
    check_rating("rating", input.rating)?;
    if let Some(avatar) = &input.avatar {
        let named = !avatar.is_empty()
            && avatar.len() <= 32
            && avatar
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
        if !named {
            return Err(invalid("avatar", "not one of the pictures"));
        }
    }
    Ok(name.to_string())
}

/// Two players cannot share a name (case ignored): the name is how they find themselves.
fn taken(err: rusqlite::Error) -> DbError {
    match err.sqlite_error_code() {
        Some(ErrorCode::ConstraintViolation) => {
            invalid("name", "someone here already has that name")
        }
        _ => err.into(),
    }
}

pub fn list(db: &Database) -> Result<Vec<Player>> {
    let conn = db.conn()?;
    let mut stmt = conn.prepare(
        "SELECT id, name, rating, games, avatar FROM local_players ORDER BY name COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Player {
            id: r.get(0)?,
            name: r.get(1)?,
            rating: r.get(2)?,
            games: r.get(3)?,
            avatar: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn add(db: &Database, input: &PlayerInput, now: i64) -> Result<Player> {
    let name = checked(input)?;
    let conn = db.conn()?;
    conn.execute(
        "INSERT INTO local_players (name, rating, avatar, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![name, input.rating, input.avatar, now],
    )
    .map_err(taken)?;
    Ok(Player {
        id: conn.last_insert_rowid(),
        name,
        rating: input.rating,
        games: 0,
        avatar: input.avatar.clone(),
    })
}

pub fn update(db: &Database, id: i64, input: &PlayerInput) -> Result<()> {
    let name = checked(input)?;
    let conn = db.conn()?;
    let n = conn
        .execute(
            "UPDATE local_players SET name = ?1, rating = ?2, avatar = ?3 WHERE id = ?4",
            params![name, input.rating, input.avatar, id],
        )
        .map_err(taken)?;
    if n == 0 {
        return Err(invalid("id", "no such player"));
    }
    Ok(())
}

pub fn remove(db: &Database, id: i64) -> Result<()> {
    db.conn()?
        .execute("DELETE FROM local_players WHERE id = ?1", [id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(name: &str, rating: i64) -> PlayerInput {
        PlayerInput {
            name: name.into(),
            rating,
            avatar: None,
        }
    }

    #[test]
    fn players_are_added_listed_by_name_changed_and_removed() {
        let db = Database::in_memory();
        let zoe = add(&db, &input("  Zoé ", 1500), 1).unwrap();
        let amine = add(&db, &input("amine", 1200), 2).unwrap();
        assert_eq!(zoe.name, "Zoé");
        let names = |db: &Database| {
            list(db)
                .unwrap()
                .into_iter()
                .map(|p| p.name)
                .collect::<Vec<_>>()
        };
        assert_eq!(names(&db), ["amine", "Zoé"]);
        update(&db, amine.id, &input("Amine", 1650)).unwrap();
        assert_eq!(list(&db).unwrap()[0].rating, 1650);
        remove(&db, zoe.id).unwrap();
        assert_eq!(names(&db), ["Amine"]);
    }

    #[test]
    fn names_are_one_line_and_unique_ratings_sane() {
        let db = Database::in_memory();
        add(&db, &input("Amine", 1200), 1).unwrap();
        let field = |r: Result<Player>| match r {
            Err(DbError::Invalid { field, .. }) => field,
            other => panic!("{other:?}"),
        };
        assert_eq!(field(add(&db, &input("AMINE", 1200), 2)), "name");
        assert_eq!(field(add(&db, &input("  ", 1200), 2)), "name");
        assert_eq!(field(add(&db, &input("a\nb", 1200), 2)), "name");
        assert_eq!(field(add(&db, &input(&"x".repeat(41), 1200), 2)), "name");
        assert_eq!(field(add(&db, &input("Zoé", 99), 2)), "rating");
        assert_eq!(field(add(&db, &input("Zoé", 3501), 2)), "rating");
        let with = |avatar: &str| PlayerInput {
            avatar: Some(avatar.into()),
            ..input("Zoé", 1200)
        };
        assert_eq!(field(add(&db, &with("../x.png"), 2)), "avatar");
        assert_eq!(field(add(&db, &with(""), 2)), "avatar");
        let zoe = add(&db, &with("piece-knight"), 2).unwrap();
        assert_eq!(zoe.avatar.as_deref(), Some("piece-knight"));
        update(&db, zoe.id, &input("Zoé", 1200)).unwrap();
        assert_eq!(list(&db).unwrap()[1].avatar, None);
        assert!(matches!(
            update(&db, 999, &input("Zoé", 1200)),
            Err(DbError::Invalid { field, .. }) if field == "id"
        ));
    }
}
