// @vitest-environment happy-dom
import { fireEvent, renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn<(cmd: string, args?: unknown) => Promise<unknown>>(async () => undefined));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { settingsDb, useSettings } from "../db/settings";
import { useFullscreenKey } from "./fullscreen";

test("F11 switches the window from its own state, and leaves the start-up choice alone", () => {
  renderHook(useFullscreenKey);
  fireEvent.keyDown(window, { key: "F11" });
  expect(invoke).toHaveBeenCalledWith("window_fullscreen", { on: undefined });
  expect(useSettings.getState().fullscreen).toBe(false);
  expect(invoke).not.toHaveBeenCalledWith("settings_set", expect.anything());
});

test("Open in full screen is saved for the next start and applied now", () => {
  settingsDb.setFullscreen(true);
  expect(invoke).toHaveBeenCalledWith("window_fullscreen", { on: true });
  expect(invoke).toHaveBeenCalledWith("settings_set", { key: "window_fullscreen", value: "on" });
});
