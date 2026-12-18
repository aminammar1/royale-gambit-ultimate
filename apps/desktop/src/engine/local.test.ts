import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, channels } = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  channels: [] as { onmessage: (m: unknown) => void }[],
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke,
  Channel: class {
    onmessage: (m: unknown) => void = () => undefined;
    constructor() {
      channels.push(this);
    }
  },
}));

import { LocalEngineError, analyseLocal, type LocalRequest } from "./local";

const REQUEST: LocalRequest = { fen: "startfen", moves: ["e2e4"], chess960: false, depth: 12, load: "light" };
const line = (depth: number, multipv = 1) => ({ depth, multipv, score: { cp: 20 }, pv: ["e7e5"] });
const flush = () => new Promise((r) => setTimeout(r));

describe("analyseLocal", () => {
  beforeEach(() => {
    invoke.mockReset();
    channels.length = 0;
    invoke.mockResolvedValue(7);
  });

  it("streams the lines and ends with the deepest depth", async () => {
    const seen: unknown[] = [];
    const done = analyseLocal(REQUEST, { onInfo: (l) => seen.push(l), signal: new AbortController().signal });
    expect(invoke).toHaveBeenCalledWith("engine_analyse", { slot: "analysis", request: REQUEST, onEvent: channels[0] });
    channels[0].onmessage({ event: "info", data: line(11, 2) });
    channels[0].onmessage({ event: "info", data: line(12) });
    channels[0].onmessage({ event: "done", data: { bestmove: "e7e5" } });
    await expect(done).resolves.toBe(12);
    expect(seen).toEqual([line(11, 2), line(12)]);
  });

  it("hands the best move to a bot, on the bot's own engine", async () => {
    const best: (string | null)[] = [];
    const bot: LocalRequest = { ...REQUEST, depth: undefined, elo: 1726, movetime: 1000, multipv: 1 };
    const done = analyseLocal(bot, { onInfo: () => undefined, onBest: (m) => best.push(m), signal: new AbortController().signal }, "bot");
    expect(invoke).toHaveBeenCalledWith("engine_analyse", { slot: "bot", request: bot, onEvent: channels[0] });
    channels[0].onmessage({ event: "done", data: { bestmove: "e7e5" } });
    await done;
    expect(best).toEqual(["e7e5"]);
  });

  it("rejects when the engine cannot answer", async () => {
    const done = analyseLocal(REQUEST, { onInfo: () => undefined, signal: new AbortController().signal });
    channels[0].onmessage({ event: "error", data: { message: "the local engine is not installed" } });
    await expect(done).rejects.toBeInstanceOf(LocalEngineError);
  });

  it("rejects when there is no Tauri core", async () => {
    invoke.mockRejectedValue(new Error("no core"));
    const done = analyseLocal(REQUEST, { onInfo: () => undefined, signal: new AbortController().signal });
    await expect(done).rejects.toBeInstanceOf(LocalEngineError);
  });

  it("stops its own search when aborted, even before it has an id", async () => {
    const early = new AbortController();
    const first = analyseLocal(REQUEST, { onInfo: () => undefined, signal: early.signal });
    early.abort();
    await expect(first).rejects.toThrow("stopped");
    await flush();
    expect(invoke).toHaveBeenCalledWith("engine_stop", { slot: "analysis", id: 7 });

    invoke.mockClear();
    const late = new AbortController();
    const seen: unknown[] = [];
    const second = analyseLocal(REQUEST, { onInfo: (l) => seen.push(l), signal: late.signal });
    await flush();
    late.abort();
    await expect(second).rejects.toThrow("stopped");
    expect(invoke).toHaveBeenCalledWith("engine_stop", { slot: "analysis", id: 7 });
    channels[1].onmessage({ event: "info", data: line(5) });
    expect(seen).toEqual([]);
  });
});
