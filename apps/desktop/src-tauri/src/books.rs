//! Learn's Books: the player opens a PDF of their own with the system's file picker. The file is
//! read here, never by the web layer, and only from a path the picker gave; the app never ships,
//! uploads or copies a book.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::ipc::Response;
use tauri::{AppHandle, DragDropEvent, Emitter, Manager, State};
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
    // The header may follow a few stray bytes, as pdf.js allows within the first kilobyte.
    let mut head = Vec::with_capacity(1024);
    std::fs::File::open(path)
        .and_then(|f| f.take(1024).read_to_end(&mut head))
        .map_err(|_| "The file could not be read.".to_owned())?;
    if !head.windows(5).any(|w| w == b"%PDF-") {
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
    file_pdf(&db, &path).map(Some)
}

/// Files a PDF of the player's (or finds it filed already).
fn file_pdf(db: &Database, path: &Path) -> Result<Book, String> {
    check_pdf(path)?;
    // The path is kept as text: one that is not UTF-8 would be kept altered and never found again.
    let Some(text) = path.to_str() else {
        return Err(
            "This file's name has characters the app cannot keep. Rename it and open it again."
                .into(),
        );
    };
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "book.pdf".into());
    books::add(db, text, &name, profile::now_ms()).map_err(|err| err.to_string())
}

/// PDFs dropped on the window, kept here until the Books page takes them: the web layer hears
/// only that a drop happened, never a path.
#[derive(Default)]
pub struct Dropped(Mutex<Vec<PathBuf>>);

fn is_pdf_name(path: &Path) -> bool {
    path.extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("pdf"))
}

/// From the window's drag-and-drop: `book-drag` (true while PDFs hover the window) and
/// `book-dropped` once they land.
pub fn on_drag_drop(app: &AppHandle, event: &DragDropEvent) {
    let pdfs = |paths: &[PathBuf]| {
        paths
            .iter()
            .filter(|p| is_pdf_name(p))
            .cloned()
            .collect::<Vec<_>>()
    };
    match event {
        DragDropEvent::Enter { paths, .. } => {
            let _ = app.emit("book-drag", !pdfs(paths).is_empty());
        }
        DragDropEvent::Leave => {
            let _ = app.emit("book-drag", false);
        }
        DragDropEvent::Drop { paths, .. } => {
            let _ = app.emit("book-drag", false);
            let found = pdfs(paths);
            if found.is_empty() {
                return;
            }
            if let Ok(mut held) = app.state::<Dropped>().0.lock() {
                *held = found;
            }
            let _ = app.emit("book-dropped", ());
        }
        _ => {}
    }
}

/// Files the PDFs last dropped on the window; a file that is not a PDF is skipped and named in
/// the error when nothing could be filed.
#[tauri::command]
pub fn book_take_dropped(
    db: State<'_, Database>,
    dropped: State<'_, Dropped>,
) -> Result<Vec<Book>, String> {
    let paths = std::mem::take(&mut *dropped.0.lock().map_err(|err| err.to_string())?);
    let mut filed = Vec::new();
    let mut last_error = None;
    for path in &paths {
        match file_pdf(&db, path) {
            Ok(book) => filed.push(book),
            Err(err) => last_error = Some(err),
        }
    }
    match (filed.is_empty(), last_error) {
        (true, Some(err)) => Err(err),
        _ => Ok(filed),
    }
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
        let late = dir.join("c.pdf");
        std::fs::write(&late, b"\r\n%PDF-1.4\n...").unwrap();
        assert!(check_pdf(&pdf).is_ok());
        assert!(check_pdf(&late).is_ok());
        assert_eq!(check_pdf(&text).unwrap_err(), "That file is not a PDF.");
        assert!(check_pdf(&dir.join("gone.pdf")).is_err());
        assert!(check_pdf(&dir).is_err());
        assert!(is_pdf_name(Path::new("Book.PDF")) && !is_pdf_name(Path::new("book.txt")));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_name_that_is_not_utf8_is_refused_not_altered() {
        use std::os::unix::ffi::OsStrExt;
        let dir = std::env::temp_dir().join(format!("rg-books-name-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let pdf = dir.join(std::ffi::OsStr::from_bytes(b"\xe9checs.pdf"));
        std::fs::write(&pdf, b"%PDF-1.7\n...").unwrap();
        let db = Database::in_memory();
        assert!(file_pdf(&db, &pdf).unwrap_err().contains("Rename it"));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
