//! Learn's Books: the player opens a PDF of their own with the system's file picker. The file is
//! read here, never by the web layer, and only from a path the picker gave; the app never ships,
//! uploads or copies a book.

use std::path::Path;

use tauri::ipc::Response;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::db::books::{self, Book};
use crate::db::{Database, profile};

/// Larger than any chess book; a bigger file is refused rather than read whole into memory.
const MAX_BYTES: u64 = 500 * 1024 * 1024;

/// Is the file there, a PDF and not too large? Read to its first bytes only.
fn check_pdf(path: &Path) -> Result<(), String> {
    use std::io::Read;
    let meta = std::fs::metadata(path).map_err(|_| "The file is no longer there.".to_owned())?;
    if !meta.is_file() {
        return Err("That is not a file.".into());
    }
    if meta.len() > MAX_BYTES {
        return Err("That file is larger than 500 MB.".into());
    }
    let mut head = [0u8; 5];
    std::fs::File::open(path)
        .and_then(|mut f| f.read_exact(&mut head))
        .map_err(|_| "The file could not be read.".to_owned())?;
    if &head != b"%PDF-" {
        return Err("That file is not a PDF.".into());
    }
    Ok(())
}

/// Opens the system's file picker; the PDF chosen is filed (or found) and returned. None when the
/// player closes the picker.
#[tauri::command]
pub async fn book_pick(app: AppHandle, db: State<'_, Database>) -> Result<Option<Book>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("Open a chess book (PDF)")
        .add_filter("PDF", &["pdf"])
        .pick_file(move |file| {
            let _ = tx.send(file);
        });
    let Some(file) = rx.await.map_err(|err| err.to_string())? else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|err| err.to_string())?;
    check_pdf(&path)?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "book.pdf".into());
    let path = path.to_string_lossy().into_owned();
    books::add(&db, &path, &name, profile::now_ms())
        .map(Some)
        .map_err(|err| err.to_string())
}

/// The bytes of a book filed here, as binary (no JSON), for pdf.js.
#[tauri::command]
pub async fn book_bytes(db: State<'_, Database>, id: i64) -> Result<Response, String> {
    let path = books::path_of(&db, id)
        .map_err(|err| err.to_string())?
        .ok_or("No such book on this computer.")?;
    let path = Path::new(&path);
    check_pdf(path)?;
    let bytes = tokio::fs::read(path)
        .await
        .map_err(|_| "The file could not be read.".to_owned())?;
    Ok(Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_pdf_passes() {
        let dir = std::env::temp_dir().join(format!("rg-books-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let pdf = dir.join("a.pdf");
        std::fs::write(&pdf, b"%PDF-1.7\n...").unwrap();
        let text = dir.join("b.pdf");
        std::fs::write(&text, b"hello").unwrap();
        assert!(check_pdf(&pdf).is_ok());
        assert_eq!(check_pdf(&text).unwrap_err(), "That file is not a PDF.");
        assert!(check_pdf(&dir.join("gone.pdf")).is_err());
        assert!(check_pdf(&dir).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
