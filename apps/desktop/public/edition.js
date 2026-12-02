// The edition before the first paint, as chosen at the last start (src/app/edition.ts keeps a
// copy here): the settings are read from SQLite only later, and the window would flip from Day
// to Night meanwhile. A file, not an inline script, for the page's CSP (script-src 'self').
try {
  const choice = localStorage.getItem("edition");
  document.documentElement.dataset.edition =
    choice === "day" || choice === "night"
      ? choice
      : matchMedia("(prefers-color-scheme: dark)").matches
        ? "night"
        : "day";
} catch {
  // No storage: the Day edition in index.html stands until the settings are read.
}
