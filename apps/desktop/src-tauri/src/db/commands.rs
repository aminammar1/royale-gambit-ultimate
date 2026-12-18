//! The web layer's door to the local store (through `src/db/` in TypeScript).

use std::collections::BTreeMap;

use tauri::State;

use super::books::{self, Book};
use super::games;
use super::learn::{self, LessonProgress};
use super::players::{self, Player, PlayerInput};
use super::profile::{self, Adopt, Card, Welcome};
use super::settings;
use super::videos::{self, Video};
use super::{Database, Result};

#[tauri::command]
pub fn profile_get(db: State<'_, Database>) -> Result<Welcome> {
    profile::status(&db)
}

#[tauri::command]
pub fn profile_register(
    db: State<'_, Database>,
    username: String,
    country: String,
) -> Result<Card> {
    profile::register(&db, &username, &country)
}

#[tauri::command]
pub fn profile_continue_as_guest(db: State<'_, Database>) -> Result<Welcome> {
    profile::continue_as_guest(&db)
}

#[tauri::command]
pub fn profile_claim(db: State<'_, Database>, user_id: String, label: String) -> Result<Welcome> {
    profile::claim(&db, &user_id, &label)
}

#[tauri::command]
pub fn profile_adopt(db: State<'_, Database>, card: Adopt) -> Result<Card> {
    profile::adopt(&db, &card)
}

#[tauri::command]
pub fn profile_mark_synced(
    db: State<'_, Database>,
    owner_id: String,
    updated_at: i64,
) -> Result<Welcome> {
    profile::mark_synced(&db, &owner_id, updated_at)
}

#[tauri::command]
pub fn settings_get(db: State<'_, Database>) -> Result<BTreeMap<String, String>> {
    settings::all(&db)
}

#[tauri::command]
pub fn settings_set(db: State<'_, Database>, key: String, value: String) -> Result<()> {
    settings::set(&db, &key, &value)
}

#[tauri::command]
pub fn game_save(db: State<'_, Database>, game: games::NewGame) -> Result<i64> {
    games::save(&db, &game)
}

#[tauri::command]
pub fn game_list(db: State<'_, Database>, name: String) -> Result<Vec<games::LocalGame>> {
    games::list_of(&db, &name)
}

#[tauri::command]
pub fn players_list(db: State<'_, Database>) -> Result<Vec<Player>> {
    players::list(&db)
}

#[tauri::command]
pub fn player_add(db: State<'_, Database>, player: PlayerInput) -> Result<Player> {
    players::add(&db, &player, profile::now_ms())
}

#[tauri::command]
pub fn player_update(db: State<'_, Database>, id: i64, player: PlayerInput) -> Result<()> {
    players::update(&db, id, &player)
}

#[tauri::command]
pub fn player_remove(db: State<'_, Database>, id: i64) -> Result<()> {
    players::remove(&db, id)
}

#[tauri::command]
pub fn learn_progress_list(db: State<'_, Database>) -> Result<Vec<LessonProgress>> {
    learn::list(&db)
}

#[tauri::command]
pub fn learn_progress_save(db: State<'_, Database>, progress: LessonProgress) -> Result<()> {
    learn::save(&db, &progress, profile::now_ms())
}

#[tauri::command]
pub fn learn_videos_list(db: State<'_, Database>) -> Result<Vec<Video>> {
    videos::list(&db)
}

#[tauri::command]
pub fn learn_video_save(db: State<'_, Database>, video: Video) -> Result<()> {
    videos::save(&db, &video, profile::now_ms())
}

#[tauri::command]
pub fn learn_video_remove(db: State<'_, Database>, id: String) -> Result<()> {
    videos::remove(&db, &id)
}

#[tauri::command]
pub fn learn_books_list(db: State<'_, Database>) -> Result<Vec<Book>> {
    books::list(&db)
}

#[tauri::command]
pub fn learn_book_save(db: State<'_, Database>, book: Book) -> Result<()> {
    books::save(&db, &book, profile::now_ms())
}

#[tauri::command]
pub fn learn_book_remove(db: State<'_, Database>, id: i64) -> Result<()> {
    books::remove(&db, id)
}

/// Deletes everything this computer keeps (after the account is deleted).
#[tauri::command]
pub fn local_data_wipe(db: State<'_, Database>) -> Result<()> {
    db.wipe()
}
