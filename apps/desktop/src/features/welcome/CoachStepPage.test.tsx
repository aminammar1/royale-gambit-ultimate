// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const { card } = vi.hoisted(() => ({ card: { current: undefined as object | undefined } }));
vi.mock("../../app/player", () => ({ usePlayerCard: () => card.current }));

import { MemoryRouter, Route, Routes } from "react-router";
import { useSettings } from "../../db/settings";
import { CoachStepPage } from "./CoachStepPage";

const renderStep = () =>
  render(
    <MemoryRouter initialEntries={["/welcome/coach"]}>
      <Routes>
        <Route path="/welcome/coach" element={<CoachStepPage />} />
        <Route path="/welcome/keep" element={<p>Keep your card</p>} />
        <Route path="/" element={<p>Front page</p>} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  card.current = undefined;
  useSettings.setState({ coachName: null, coachPiece: "rook" });
});

describe("registration's coach step", () => {
  it("keeps the piece and name, then goes on to keep the card", () => {
    card.current = { username: "tal" };
    renderStep();
    expect(screen.getByText(/Step 2 of 3/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "King" }));
    fireEvent.click(screen.getByRole("button", { name: "Leo" }));
    expect(screen.getByText("Leo says")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(useSettings.getState()).toMatchObject({ coachPiece: "king", coachName: "Leo" });
    expect(screen.getByText("Keep your card")).toBeTruthy();
  });

  it("lets a guest without a card go on to the front page, and Later leaves the name for Game Review", () => {
    renderStep();
    expect(screen.getByText(/Step 2 of 2/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(useSettings.getState().coachName).toBeNull();
    expect(screen.getByText("Front page")).toBeTruthy();
  });

  it("refuses a name the review service would refuse", () => {
    renderStep();
    fireEvent.change(screen.getByLabelText("Its name"), { target: { value: "{move}" } });
    expect(screen.getByRole("alert").textContent).toMatch(/Start with a letter or a digit/);
    expect(screen.getByRole("button", { name: "Continue" }).hasAttribute("disabled")).toBe(true);
  });
});
