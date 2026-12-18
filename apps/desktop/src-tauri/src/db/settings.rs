//! Player settings: the board, the edition, the engine, the nav, the page and the window. Only
//! known keys with allowed values are written, so the web layer cannot fill the table with
//! anything else. Every key `src/db/settings.ts` saves must be here (`settings.test.ts` checks).

use std::collections::BTreeMap;

use rusqlite::params;

use super::{Database, DbError, Result};

const ON_OFF: Allowed = Allowed::OneOf(&["on", "off"]);
const COLOURS: Allowed =
    Allowed::OneOf(&["theme", "yellow", "green", "blue", "orange", "red", "ink"]);

/// What a setting may hold.
enum Allowed {
    OneOf(&'static [&'static str]),
    /// A JSON document (a list of names, the reviewed games) of at most this many bytes.
    Json(usize),
    /// A name of 1 to this many characters: letters, digits, spaces, ' ’ . -, starting with a
    /// letter or digit and ending without a space (the coach's name; the review service's rule).
    Name(usize),
}

fn is_name(value: &str, max: usize) -> bool {
    let count = value.chars().count();
    (1..=max).contains(&count)
        && value.chars().next().is_some_and(char::is_alphanumeric)
        && !value.ends_with(' ')
        && value
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, ' ' | '\'' | '\u{2019}' | '.' | '-'))
}

/// Every key the app stores, with the values it accepts.
const ALLOWED: &[(&str, Allowed)] = &[
    (
        "board_theme",
        Allowed::OneOf(&[
            "newspaper",
            "newsprint",
            "tournament",
            "green",
            "ocean",
            "wood",
            "walnut",
            "champion",
            "freestyle",
            "arcade",
            "sakura",
            "contrast",
        ]),
    ),
    (
        "board_pieces",
        Allowed::OneOf(&[
            "classic",
            "cburnett",
            "chessnut",
            "fantasy",
            "spatial",
            "celtic",
            "rhosgfx",
            "staunton-wood",
            "staunton-basic",
        ]),
    ),
    ("board_coordinates", ON_OFF),
    ("board_last_move", ON_OFF),
    ("board_legal_moves", ON_OFF),
    ("board_arrows", ON_OFF),
    ("board_sounds", ON_OFF),
    ("board_highlight", COLOURS),
    ("board_mark_colour", COLOURS),
    ("board_arrow_colour", COLOURS),
    (
        "board_arrow_style",
        Allowed::OneOf(&["printed", "lichess", "broad", "thin", "dashed"]),
    ),
    (
        "piece_speed",
        Allowed::OneOf(&["fast", "normal", "slow", "off"]),
    ),
    ("edition", Allowed::OneOf(&["system", "day", "night"])),
    (
        "engine_depth",
        Allowed::OneOf(&["12", "16", "20", "24", "28", "infinite"]),
    ),
    ("engine_load", Allowed::OneOf(&["full", "light"])),
    ("live_accuracy", ON_OFF),
    ("nav_collapsed", ON_OFF),
    ("page_size", Allowed::OneOf(&["auto", "85", "100", "115"])),
    ("window_fullscreen", ON_OFF),
    ("coach_on", ON_OFF),
    (
        "coach_piece",
        Allowed::OneOf(&["king", "queen", "rook", "bishop", "knight", "pawn"]),
    ),
    ("coach_name", Allowed::Name(16)),
    (
        "coach_tint",
        Allowed::OneOf(&[
            "paper", "wood", "olive", "ocean", "gold", "sakura", "arcade",
        ]),
    ),
    (
        "coach_accessory",
        Allowed::OneOf(&[
            "none",
            "glasses",
            "monocle",
            "bowtie",
            "scarf",
            "headphones",
        ]),
    ),
    ("coach_speaks", Allowed::OneOf(&["all", "big", "mine"])),
    ("library_my_names", Allowed::Json(4 * 1024)),
    ("reviewed_games", Allowed::Json(256 * 1024)),
];

/// All stored settings; keys never set are absent (the app uses its defaults).
pub fn all(db: &Database) -> Result<BTreeMap<String, String>> {
    let conn = db.conn()?;
    let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut out = BTreeMap::new();
    for row in rows {
        let (key, value) = row?;
        out.insert(key, value);
    }
    Ok(out)
}

/// Stores one setting, or refuses an unknown key or value.
pub fn set(db: &Database, key: &str, value: &str) -> Result<()> {
    let Some((_, allowed)) = ALLOWED.iter().find(|(k, _)| *k == key) else {
        return Err(DbError::Invalid {
            field: key.into(),
            message: "not a setting".into(),
        });
    };
    match allowed {
        Allowed::OneOf(values) if !values.contains(&value) => {
            return Err(DbError::Invalid {
                field: key.into(),
                message: format!("must be one of {}", values.join(", ")),
            });
        }
        Allowed::Json(max)
            if value.len() > *max || serde_json::from_str::<serde_json::Value>(value).is_err() =>
        {
            return Err(DbError::Invalid {
                field: key.into(),
                message: format!("must be JSON of at most {max} bytes"),
            });
        }
        Allowed::Name(max) if !is_name(value, *max) => {
            return Err(DbError::Invalid {
                field: key.into(),
                message: format!("must be a name of 1 to {max} letters, digits, spaces, ' . or -"),
            });
        }
        _ => {}
    }
    db.conn()?.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_machine_has_no_settings() {
        assert!(all(&Database::in_memory()).unwrap().is_empty());
    }

    #[test]
    fn a_setting_is_stored_and_replaced() {
        let db = Database::in_memory();
        set(&db, "board_theme", "wood").unwrap();
        set(&db, "board_theme", "newspaper").unwrap();
        set(&db, "board_arrows", "off").unwrap();
        let s = all(&db).unwrap();
        assert_eq!(s.get("board_theme").map(String::as_str), Some("newspaper"));
        assert_eq!(s.get("board_arrows").map(String::as_str), Some("off"));
        assert_eq!(s.len(), 2);
    }

    #[test]
    fn unknown_keys_and_values_are_refused() {
        let db = Database::in_memory();
        assert!(matches!(
            set(&db, "favourite_colour", "red"),
            Err(DbError::Invalid { .. })
        ));
        assert!(matches!(
            set(&db, "board_theme", "neon"),
            Err(DbError::Invalid { .. })
        ));
        assert!(matches!(
            set(&db, "edition", ""),
            Err(DbError::Invalid { .. })
        ));
        assert!(matches!(
            set(&db, "library_my_names", "not json"),
            Err(DbError::Invalid { .. })
        ));
        assert!(matches!(
            set(
                &db,
                "library_my_names",
                &format!("[\"{}\"]", "a".repeat(5000))
            ),
            Err(DbError::Invalid { .. })
        ));
        assert!(all(&db).unwrap().is_empty());
    }

    #[test]
    fn the_coach_is_kept_and_a_bad_name_refused() {
        let db = Database::in_memory();
        set(&db, "coach_piece", "bishop").unwrap();
        set(&db, "coach_name", "Sir Hop").unwrap();
        set(&db, "coach_name", "Zoë O\u{2019}Neil").unwrap();
        set(&db, "coach_on", "off").unwrap();
        for bad in ["", " Kit", "Kit ", "{move}", "a<b>", "seventeen letters"] {
            assert!(
                matches!(set(&db, "coach_name", bad), Err(DbError::Invalid { .. })),
                "{bad:?}"
            );
        }
        assert!(matches!(
            set(&db, "coach_piece", "dragon"),
            Err(DbError::Invalid { .. })
        ));
        let s = all(&db).unwrap();
        assert_eq!(
            s.get("coach_name").map(String::as_str),
            Some("Zoë O\u{2019}Neil")
        );
        assert_eq!(s.get("coach_piece").map(String::as_str), Some("bishop"));
        assert_eq!(s.len(), 3);
    }

    #[test]
    fn every_setting_survives_a_restart() {
        // One accepted value per key, written to a file, then read back by a new connection.
        let path = std::env::temp_dir().join(format!("rg-settings-{}.sqlite3", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let value = |allowed: &Allowed| match allowed {
            Allowed::OneOf(values) => values[values.len() - 1].to_string(),
            Allowed::Json(_) => r#"["x"]"#.to_string(),
            Allowed::Name(_) => "Sir Hop".to_string(),
        };
        {
            let db = Database::open(&path).unwrap();
            for (key, allowed) in ALLOWED {
                set(&db, key, &value(allowed)).unwrap();
            }
        }
        let back = all(&Database::open(&path).unwrap()).unwrap();
        let _ = std::fs::remove_file(&path);
        for (key, allowed) in ALLOWED {
            assert_eq!(back.get(*key), Some(&value(allowed)), "{key}");
        }
        assert_eq!(back.len(), ALLOWED.len());
    }

    #[test]
    fn the_newer_settings_are_kept() {
        let db = Database::in_memory();
        set(&db, "window_fullscreen", "on").unwrap();
        set(&db, "page_size", "85").unwrap();
        set(&db, "engine_depth", "infinite").unwrap();
        set(&db, "library_my_names", r#"["magnus"]"#).unwrap();
        let s = all(&db).unwrap();
        assert_eq!(s.get("window_fullscreen").map(String::as_str), Some("on"));
        assert_eq!(
            s.get("library_my_names").map(String::as_str),
            Some(r#"["magnus"]"#)
        );
        assert_eq!(s.len(), 4);
    }
}
