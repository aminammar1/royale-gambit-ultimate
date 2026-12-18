// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { MemoryRouter } from "react-router";
import { DEFAULTS, useSettings } from "../../db/settings";
import { CoachSettingsPage } from "./CoachSettingsPage";

afterEach(() => {
  cleanup();
  useSettings.setState({ ...DEFAULTS });
  invoke.mockClear();
});

const saved = () =>
  Object.fromEntries(invoke.mock.calls.map(([, a]) => [(a as { key: string }).key, (a as { value: string }).value]));

describe("Settings › Coach", () => {
  it("saves the piece, the name, the colour, the accessory, when it speaks and the switch", () => {
    useSettings.setState({ coachName: "Monty" });
    render(
      <MemoryRouter>
        <CoachSettingsPage />
      </MemoryRouter>,
    );
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Piece" })).getByRole("radio", { name: "Bishop" }));
    fireEvent.change(screen.getByLabelText("Its name"), { target: { value: "Ellie" } });
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    fireEvent.click(screen.getByRole("radio", { name: "Champion gold" }));
    fireEvent.click(screen.getByRole("radio", { name: /Bow tie/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Only my own moves" }));
    fireEvent.click(screen.getByRole("switch", { name: /Coach on Game Review/ }));
    expect(useSettings.getState()).toMatchObject({
      coachPiece: "bishop",
      coachName: "Ellie",
      coachTint: "gold",
      coachAccessory: "bowtie",
      coachSpeaks: "mine",
      coachOn: false,
    });
    expect(saved()).toMatchObject({
      coach_piece: "bishop",
      coach_name: "Ellie",
      coach_tint: "gold",
      coach_accessory: "bowtie",
      coach_speaks: "mine",
      coach_on: "off",
    });
    expect(screen.getByText("Ellie says")).toBeTruthy();
  });
});
