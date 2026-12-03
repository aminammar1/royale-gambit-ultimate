// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { START_FEN } from "../../chess/game";
import { ThemedBoard } from "./ThemedBoard";

// An 800px board at the window's corner: each square is 100px, a1's centre at (50, 750).
const at = (square: string) => ({
  clientX: (square.charCodeAt(0) - 97) * 100 + 50,
  clientY: (8 - Number(square[1])) * 100 + 50,
});

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: 800,
    height: 800,
    right: 800,
    bottom: 800,
    toJSON: () => ({}),
  });
  HTMLElement.prototype.setPointerCapture = () => {};
  HTMLElement.prototype.releasePointerCapture = () => {};
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
});

const board = () => screen.getByRole("group", { name: "Board" });
const down = (square: string) => fireEvent.pointerDown(board(), { ...at(square), button: 0, pointerId: 1 });
const move = (square: string) => fireEvent.pointerMove(board(), { ...at(square), pointerId: 1 });
const up = (square: string) => fireEvent.pointerUp(board(), { ...at(square), button: 0, pointerId: 1 });

describe("the board", () => {
  it("draws the thirty-two pieces of the start", () => {
    const { container } = render(
      <ThemedBoard fen={START_FEN} orientation="white" onMove={() => false} label="Board" />,
    );
    expect(container.querySelectorAll("[data-piece]")).toHaveLength(32);
  });

  it("a move keeps every piece's element where it was, so the browser glides it (a moved element jumps)", () => {
    const afterE4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    const { container, rerender } = render(
      <ThemedBoard fen={afterE4} orientation="white" onMove={() => false} label="Board" />,
    );
    const before = [...container.querySelectorAll("[data-piece]")];
    // Black's e7 pawn goes past pieces drawn after it in board order.
    rerender(
      <ThemedBoard
        fen="rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2"
        orientation="white"
        onMove={() => false}
        label="Board"
      />,
    );
    const after = [...container.querySelectorAll("[data-piece]")].map((el) => before.indexOf(el));
    expect(after).toEqual(before.map((_, i) => i));
  });

  it("pressing a piece of the side to move picks it at once", () => {
    const onPick = vi.fn();
    render(<ThemedBoard fen={START_FEN} orientation="white" onMove={() => false} onPick={onPick} label="Board" />);
    down("e2");
    expect(onPick).toHaveBeenLastCalledWith("e2");
  });

  it("a piece of the other side, or an empty square, drops the pick", () => {
    const onPick = vi.fn();
    render(<ThemedBoard fen={START_FEN} orientation="white" onMove={() => false} onPick={onPick} label="Board" />);
    down("e7");
    expect(onPick).toHaveBeenLastCalledWith(undefined);
  });

  it("with a piece picked, pressing one of its squares plays there", () => {
    const onMove = vi.fn(() => true);
    render(
      <ThemedBoard
        fen={START_FEN}
        orientation="white"
        onMove={onMove}
        selected="e2"
        targets={[{ square: "e4", capture: false }]}
        label="Board"
      />,
    );
    down("e4");
    expect(onMove).toHaveBeenCalledWith("e2", "e4", "click");
  });

  it("pressing the picked piece again puts it down", () => {
    const onPick = vi.fn();
    render(
      <ThemedBoard
        fen={START_FEN}
        orientation="white"
        onMove={() => false}
        onPick={onPick}
        selected="e2"
        label="Board"
      />,
    );
    down("e2");
    up("e2");
    expect(onPick).toHaveBeenLastCalledWith(undefined);
  });

  it("dragging a piece to a square plays the move as a drop", () => {
    const onMove = vi.fn(() => true);
    render(<ThemedBoard fen={START_FEN} orientation="white" onMove={onMove} onPick={() => {}} label="Board" />);
    down("e2");
    act(() => void move("e3"));
    act(() => void move("e4"));
    up("e4");
    expect(onMove).toHaveBeenCalledWith("e2", "e4", "drop");
  });

  it("while a piece is dragged, its square is left empty: no faded copy stays behind (as on chess sites)", () => {
    const { container } = render(
      <ThemedBoard fen={START_FEN} orientation="white" onMove={() => false} onPick={() => {}} label="Board" />,
    );
    down("f1");
    act(() => void move("e2"));
    act(() => void move("d3"));
    const onSquare = [...container.querySelectorAll<HTMLElement>("[data-piece='wB']")].find(
      (el) => el.style.transform === "translate(500%, 700%)",
    );
    expect(onSquare?.style.opacity).toBe("0");
  });

  it("the target square lights up when the piece lands, not before; the start square at once", () => {
    vi.useFakeTimers();
    const afterE4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    const { container, rerender } = render(
      <ThemedBoard fen={START_FEN} orientation="white" onMove={() => false} label="Board" />,
    );
    rerender(
      <ThemedBoard
        fen={afterE4}
        lastMove={{ from: "e2", to: "e4" }}
        orientation="white"
        onMove={() => false}
        label="Board"
      />,
    );
    const lit = (sq: string) => container.querySelector(`[data-square="${sq}"]`)?.hasAttribute("data-last");
    expect(lit("e2")).toBe(true);
    expect(lit("e4")).toBe(false);
    act(() => vi.advanceTimersByTime(1000));
    expect(lit("e4")).toBe(true);
  });

  it("a flipped board reads squares from Black's side", () => {
    const onPick = vi.fn();
    const black = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    render(<ThemedBoard fen={black} orientation="black" onMove={() => false} onPick={onPick} label="Board" />);
    // On a flipped board, Black's e7 pawn sits where White's d2 would be.
    down("d2");
    expect(onPick).toHaveBeenLastCalledWith("e7");
  });

  it("a preview board does not pick anything up", () => {
    const onPick = vi.fn();
    render(
      <ThemedBoard
        fen={START_FEN}
        orientation="white"
        onMove={() => false}
        onPick={onPick}
        interactive={false}
        label="Board"
      />,
    );
    down("e2");
    expect(onPick).not.toHaveBeenCalled();
  });

  it("the right button draws an arrow; drawing it again takes it away; a left press wipes them", () => {
    const { container } = render(
      <ThemedBoard fen={START_FEN} orientation="white" onMove={() => false} onPick={() => {}} label="Board" />,
    );
    // Mouse events, as WebKit (the Tauri window) sends them for the right button.
    const right = (kind: "pointerDown" | "pointerMove" | "pointerUp", square: string) => {
      const event = { pointerDown: "mouseDown", pointerMove: "mouseMove", pointerUp: "mouseUp" } as const;
      act(
        () => void fireEvent[event[kind]](board(), { ...at(square), button: 2, buttons: kind === "pointerUp" ? 0 : 2 }),
      );
    };
    const arrows = () => container.querySelectorAll("[data-drawings] polyline").length;
    right("pointerDown", "g1");
    right("pointerMove", "f3");
    right("pointerUp", "f3");
    // A knight's arrow: an ink shaft over its paper casing, bent once.
    expect(arrows()).toBe(2);
    expect(container.querySelector("[data-drawings] polyline")?.getAttribute("points")?.split(" ")).toHaveLength(3);
    right("pointerDown", "g1");
    right("pointerUp", "f3");
    expect(arrows()).toBe(0);
    // A right click on one square fills it with the marking colour.
    right("pointerDown", "e4");
    right("pointerUp", "e4");
    const marked = () => [...container.querySelectorAll("[data-marked]")].map((e) => e.getAttribute("data-square"));
    expect(marked()).toEqual(["e4"]);
    down("a3");
    expect(marked()).toEqual([]);
  });

  it("draws even when WebKit swallows the release after its context menu", () => {
    const { container } = render(
      <ThemedBoard fen={START_FEN} orientation="white" onMove={() => false} onPick={() => {}} label="Board" />,
    );
    act(() => void fireEvent.mouseDown(board(), { ...at("e2"), button: 2, buttons: 2 }));
    act(() => void fireEvent.contextMenu(board(), { ...at("e2"), button: 2, buttons: 2 }));
    act(() => void fireEvent.mouseMove(board(), { ...at("e3"), buttons: 2 }));
    // No mouseup ever comes: the next move with no button held ends the arrow where it is.
    act(() => void fireEvent.mouseMove(board(), { ...at("e4"), buttons: 0 }));
    expect(container.querySelectorAll("[data-drawings] polyline").length).toBe(2);
  });

  it("draws when only the context-menu event arrives for the right press", () => {
    const { container } = render(
      <ThemedBoard fen={START_FEN} orientation="white" onMove={() => false} onPick={() => {}} label="Board" />,
    );
    act(() => void fireEvent.contextMenu(board(), { ...at("c4"), button: 2, buttons: 2 }));
    act(() => void fireEvent.mouseUp(board(), { ...at("c4"), button: 2, buttons: 0 }));
    expect([...container.querySelectorAll("[data-marked]")].map((e) => e.getAttribute("data-square"))).toEqual(["c4"]);
  });

  it("a context menu right after a drawing (Windows sends it on release) draws nothing more", () => {
    const { container } = render(
      <ThemedBoard fen={START_FEN} orientation="white" onMove={() => false} onPick={() => {}} label="Board" />,
    );
    act(() => void fireEvent.mouseDown(board(), { ...at("c4"), button: 2, buttons: 2 }));
    act(() => void fireEvent.mouseUp(board(), { ...at("c4"), button: 2, buttons: 0 }));
    act(() => void fireEvent.contextMenu(board(), { ...at("c4"), button: 2, buttons: 0 }));
    act(() => void fireEvent.mouseMove(board(), { ...at("c5"), buttons: 0 }));
    expect([...container.querySelectorAll("[data-marked]")].map((e) => e.getAttribute("data-square"))).toEqual(["c4"]);
  });
});

describe("promotion on the board", () => {
  const promoting = "8/4P3/8/8/8/8/k7/4K3 w - - 0 1";

  it("offers the four pieces over the board; a click picks one", () => {
    const onPromote = vi.fn();
    render(
      <ThemedBoard
        fen={promoting}
        orientation="white"
        onMove={() => false}
        promotion={{ square: "e8", color: "w" }}
        onPromote={onPromote}
        label="Board"
      />,
    );
    const choice = screen.getByRole("dialog", { name: "Promote the pawn" });
    expect([...choice.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"))).toEqual([
      "Queen",
      "Knight",
      "Rook",
      "Bishop",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Knight" }));
    expect(onPromote).toHaveBeenLastCalledWith("n");
  });

  it("a press elsewhere on the board, or Escape, takes the move back", () => {
    const onPromote = vi.fn();
    const onMove = vi.fn(() => false);
    const { container } = render(
      <ThemedBoard
        fen={promoting}
        orientation="white"
        onMove={onMove}
        promotion={{ square: "e8", color: "w" }}
        onPromote={onPromote}
        label="Board"
      />,
    );
    const backdrop = container.querySelector("[data-promotion-backdrop]");
    if (!backdrop) throw new Error("no backdrop");
    fireEvent.pointerDown(backdrop, { ...at("a1"), button: 0, pointerId: 1 });
    expect(onPromote).toHaveBeenLastCalledWith(undefined);
    expect(onMove).not.toHaveBeenCalled();
    onPromote.mockClear();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onPromote).toHaveBeenLastCalledWith(undefined);
  });
});
