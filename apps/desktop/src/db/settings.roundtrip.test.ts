import { describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<void>>(() => Promise.resolve()),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { DEFAULTS, fromRows, settingsDb, useSettings } from "./settings";

// What a restart reads back: every row each setter saved, in order (the last write wins).
const rows = () => {
  const out: Record<string, string> = {};
  for (const [command, args] of invoke.mock.calls)
    if (command === "settings_set" && args) out[String(args.key)] = String(args.value);
  return out;
};

describe("every setting after a restart", () => {
  it("comes back as it was set", () => {
    settingsDb.setBoardTheme("wood");
    settingsDb.setPieces("fantasy");
    settingsDb.setDisplay("coordinates", false);
    settingsDb.setDisplay("arrows", false);
    settingsDb.setEdition("night");
    settingsDb.setEngineDepth("infinite");
    settingsDb.setEngineLoad("light");
    settingsDb.setLiveAccuracy(false);
    settingsDb.setSounds(false);
    settingsDb.setPieceSpeed("slow");
    settingsDb.setHighlight("blue");
    settingsDb.setMarkColour("green");
    settingsDb.setArrowColour("orange");
    settingsDb.setArrowStyle("dashed");
    settingsDb.setMyName("magnus", true);
    settingsDb.setReviewed(["key:abc"], { id: "r1", white: 80.5, black: 70 });
    settingsDb.setNavCollapsed(true);
    settingsDb.setPageSize("85");
    settingsDb.setFullscreen(true);
    settingsDb.setCoachOn(false);
    settingsDb.setCoach("knight", "Sir Hop");
    settingsDb.setCoachTint("sakura");
    settingsDb.setCoachAccessory("scarf");
    settingsDb.setCoachSpeaks("big");

    const now: Partial<ReturnType<typeof useSettings.getState>> = { ...useSettings.getState() };
    delete now.loaded;
    // Every setting was changed here, so a new one this test forgets fails the next line.
    for (const key of Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[])
      expect(now[key], `${key} is set by this test`).not.toEqual(DEFAULTS[key]);
    expect(fromRows(rows())).toEqual(now);
  });
});
