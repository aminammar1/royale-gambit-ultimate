import { invoke } from "@tauri-apps/api/core";

/**
 * Deletes everything this computer keeps (the card, settings, local games, players, Learn's
 * progress, videos and books, and the webview's own storage), then starts the app again on its
 * first run. Used once the account is deleted.
 */
export async function wipeLocalData(): Promise<void> {
  await invoke("local_data_wipe");
  localStorage.clear();
  sessionStorage.clear();
  // A fresh page: nothing kept in memory, the router back at its start.
  window.location.replace(window.location.pathname);
}
