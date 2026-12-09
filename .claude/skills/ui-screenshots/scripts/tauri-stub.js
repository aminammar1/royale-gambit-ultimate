// Playwright init script: lets the client run in plain Vite (no Tauri) for screenshots.
// A registered guest with no session; extend `responses` when a screen needs other commands.
(() => {
  const now = Date.now();
  const responses = {
    auth_restore: { state: "guest" },
    auth_gateway_url: "http://localhost:8080",
    profile_get: {
      state: "registered",
      cardNo: "000215",
      username: "kingside_tal",
      country: "FR",
      registeredAt: now,
      ownerId: null,
      ownerLabel: null,
      updatedAt: now,
      synced: true,
    },
    settings_get: {},
    settings_set: null,
  };
  let nextId = 1;
  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd) => {
      if (cmd in responses) return structuredClone(responses[cmd]);
      console.warn("[tauri-stub] no response for", cmd);
      return null;
    },
    transformCallback: () => nextId++,
    unregisterCallback: () => {},
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
})();
