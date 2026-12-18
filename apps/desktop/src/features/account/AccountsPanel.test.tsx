// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { MemoryRouter } from "react-router";
import { useSession } from "../../api/auth/session";
import { AccountsPanel } from "./AccountsPanel";

beforeAll(() => {
  // happy-dom's <dialog> has no modal methods.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

afterEach(() => {
  cleanup();
  invoke.mockReset();
});

const signedIn = () =>
  useSession.setState({
    status: "signedIn",
    account: { userId: "u1", role: "user", accessToken: "t", expiresAt: Date.now() + 60_000 },
  });

const deleteAndConfirm = async () => {
  render(
    <MemoryRouter>
      <AccountsPanel />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
  const confirm = screen.getAllByRole("button", { name: "Delete account" }).at(-1);
  if (!confirm) throw new Error("no confirm button");
  fireEvent.click(confirm);
};

describe("Delete account", () => {
  it("deletes on the server first, then clears this computer", async () => {
    signedIn();
    const replace = vi.fn();
    vi.stubGlobal("location", { ...window.location, pathname: "/settings", replace });
    localStorage.setItem("edition", "night");
    invoke.mockImplementation((command: string) =>
      Promise.resolve(command === "auth_delete_account" ? { state: "guest" } : null),
    );
    await deleteAndConfirm();
    await waitFor(() => expect(replace).toHaveBeenCalled());
    expect(invoke.mock.calls.map(([c]) => c as string)).toEqual(["auth_delete_account", "local_data_wipe"]);
    expect(localStorage.getItem("edition")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("touches nothing here when the server could not delete the account", async () => {
    signedIn();
    invoke.mockImplementation((command: string) =>
      command === "auth_delete_account"
        ? Promise.reject({ kind: "network", message: "offline" })
        : Promise.resolve({ state: "signedIn", userId: "u1", role: "user", accessToken: "t", expiresAt: 1 }),
    );
    await deleteAndConfirm();
    await waitFor(() => expect(screen.getByRole("status").textContent).not.toBe(""));
    expect(invoke.mock.calls.map(([c]) => c as string)).not.toContain("local_data_wipe");
  });

  it("is offered only when signed in", () => {
    useSession.setState({ status: "guest", account: undefined });
    invoke.mockResolvedValue([]);
    render(
      <MemoryRouter>
        <AccountsPanel />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: "Delete account" })).toBeNull();
  });
});
