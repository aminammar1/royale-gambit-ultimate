import { describe, expect, it } from "vitest";
import keys from "../../../../contracts/fixtures/review/keys.json";
import { createReviewApi, gameKey } from "./review";

describe("a game's key", () => {
  it.each(keys.keys)("is the one the review service gives ($name)", async (g) => {
    expect(await gameKey(g.start_fen, g.moves)).toBe(g.key);
  });
});

const stream = (text: string) =>
  new Response(new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode(text)), c.close()) }));

describe("following a review", () => {
  it("reads plies and progress up to done", async () => {
    const body =
      'event: ply\ndata: {"ply":1}\n\n: waiting\n\nevent: progress\ndata: {"done_plies":1}\n\nevent: done\ndata: {"id":"r"}\n\n';
    const api = createReviewApi(() => Promise.resolve(stream(body)));
    const got = [];
    for await (const e of api.follow("r")) got.push(e.event);
    expect(got).toEqual(["ply", "progress", "done"]);
  });

  it("says offline when the stream breaks before done", async () => {
    const api = createReviewApi(() => Promise.resolve(stream('event: ply\ndata: {"ply":1}\n\n')));
    const read = async () => {
      for await (const e of api.follow("r")) void e;
    };
    await expect(read()).rejects.toEqual({ kind: "offline" });
  });
});
