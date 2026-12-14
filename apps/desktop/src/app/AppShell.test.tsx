// @vitest-environment happy-dom
import { act, render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

vi.mock("../ui/SideNav", () => ({ SideNav: () => null }));
// No page-turn animation: happy-dom cancels it with an unhandled rejection.
vi.mock("motion/react", async (load) => ({
  ...(await load<typeof import("motion/react")>()),
  useReducedMotion: () => true,
}));

describe("AppShell", () => {
  it("opens each page at its top, not where the last page was scrolled to", async () => {
    const router = createMemoryRouter(
      [
        {
          element: <AppShell />,
          children: [
            { path: "/", element: <p>home</p> },
            { path: "/puzzles", element: <p>puzzles</p> },
          ],
        },
      ],
      { initialEntries: ["/"] },
    );
    const { container } = render(<RouterProvider router={router} />);
    const main = container.querySelector("main");
    if (!main) throw new Error("no main");
    main.scrollTop = 638;
    await act(() => router.navigate("/puzzles"));
    expect(main.scrollTop).toBe(0);
  });
});
