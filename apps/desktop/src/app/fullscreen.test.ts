// @vitest-environment happy-dom
import { fireEvent, renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn<(cmd: string, args?: unknown) => Promise<unknown>>(async () => undefined));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { useSettings } from "../db/settings";
import { useFullscreenKey } from "./fullscreen";

test("F11 fills the screen and leaves it again, keeping the choice for the next start", () => {
  renderHook(useFullscreenKey);
  fireEvent.keyDown(window, { key: "F11" });
  expect(useSettings.getState().fullscreen).toBe(true);
  expect(invoke).toHaveBeenCalledWith("window_fullscreen", { on: true });
  expect(invoke).toHaveBeenCalledWith("settings_set", { key: "window_fullscreen", value: "on" });
  fireEvent.keyDown(window, { key: "F11" });
  expect(useSettings.getState().fullscreen).toBe(false);
  expect(invoke).toHaveBeenCalledWith("window_fullscreen", { on: false });
});
