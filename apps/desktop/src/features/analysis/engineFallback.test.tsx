// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { analyseLocal, analyse } = vi.hoisted(() => ({ analyseLocal: vi.fn(), analyse: vi.fn() }));
vi.mock("../../engine/local", () => ({ analyseLocal, LOCAL_ENGINE: { name: "Stockfish", version: "19" } }));
vi.mock("../../api", () => ({ analysis: { analyse } }));

import { useEngineAnalysis } from "./useEngineAnalysis";

const LINE = { depth: 12, multipv: 1, score: { cp: 30 }, pv: ["e2e4"] };

describe("useEngineAnalysis", () => {
  afterEach(() => vi.useRealTimers());

  it("searches on the local engine first", async () => {
    vi.useFakeTimers();
    analyseLocal.mockImplementationOnce((_r, { onInfo }) => {
      onInfo(LINE);
      return Promise.resolve(12);
    });
    const { result } = renderHook(() => useEngineAnalysis("fen-a", [], true, 0, 12));
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(result.current).toEqual({
      status: "done",
      result: {
        lines: [LINE],
        depth: 12,
        engine: { name: "Stockfish", version: "19" },
        cached: false,
        source: "local",
      },
    });
    expect(analyseLocal.mock.calls[0][0]).toEqual({
      fen: "fen-a",
      moves: [],
      chess960: false,
      depth: 12,
      load: "full",
    });
  });

  it("asks the server when the local engine cannot answer, an infinite search at its deepest", async () => {
    vi.useFakeTimers();
    analyseLocal.mockRejectedValueOnce(new Error("the local engine is not installed"));
    analyse.mockResolvedValue({ lines: [LINE], depth: 28, engine: { name: "Stockfish", version: "19" }, cached: true });
    const { result } = renderHook(() => useEngineAnalysis("fen-b", ["e2e4"], true, 0, "infinite"));
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(analyse.mock.calls[0][0]).toMatchObject({ fen: "fen-b", moves: ["e2e4"], depth: 28 });
    expect(result.current).toMatchObject({ status: "done", result: { source: "server", cached: true } });

    // The rest of the session goes to the server.
    analyseLocal.mockClear();
    renderHook(() => useEngineAnalysis("fen-c", [], true, 0, 12));
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(analyseLocal).not.toHaveBeenCalled();
    expect(analyse).toHaveBeenCalledTimes(2);
  });
});
