// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));

import { MemoryRouter, useLocation } from "react-router";
import { useSettings } from "../db/settings";
import { SideNav } from "./SideNav";

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

const mount = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <SideNav />
      <Where />
    </MemoryRouter>,
  );

// happy-dom's own window object: matchMedia reads its size.
const viewport = (width: number) =>
  (
    window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }
  ).happyDOM.setViewport({ width, height: 900 });

afterEach(() => {
  cleanup();
  useSettings.setState({ navCollapsed: false });
});

describe("the nav", () => {
  it("opens a section on Ctrl and its number, and narrows on Ctrl+B", () => {
    viewport(1440);
    mount();
    fireEvent.keyDown(window, { key: "6", ctrlKey: true });
    expect(screen.getByTestId("where").textContent).toBe("/puzzles");
    fireEvent.keyDown(window, { key: "3", ctrlKey: true });
    expect(screen.getByTestId("where").textContent).toBe("/champions");
    fireEvent.keyDown(window, { key: "5" }); // a plain digit is the page's, not the nav's
    fireEvent.keyDown(window, { key: "1", ctrlKey: true });
    expect(screen.getByTestId("where").textContent).toBe("/");
    expect(screen.getByText("Home")).toBeTruthy();
    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(useSettings.getState().navCollapsed).toBe(true);
    // On the rail the names leave the rows and stay as the links' names.
    expect(screen.queryByText("Home")).toBeNull();
    expect(screen.getByRole("link", { name: "Home" })).toBeTruthy();
  });

  it("is a rail under 1200 px, whatever the choice", () => {
    viewport(1024);
    mount();
    expect(screen.queryByText("Home")).toBeNull();
    expect(screen.queryByRole("button", { name: /Narrow the nav|Widen the nav/ })).toBeNull();
  });
});
