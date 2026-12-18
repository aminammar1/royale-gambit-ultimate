import { describe, expect, it } from "vitest";
import { clock, parseVideo, readClock } from "./youtube";

describe("parseVideo", () => {
  it("reads every kind of link to a video, with its start", () => {
    const id = "dQw4w9WgXcQ";
    expect(parseVideo(`https://www.youtube.com/watch?v=${id}`)).toEqual({ id, t: 0 });
    expect(parseVideo(`youtube.com/watch?v=${id}&t=1m30s`)).toEqual({ id, t: 90 });
    expect(parseVideo(`https://youtu.be/${id}?t=42`)).toEqual({ id, t: 42 });
    expect(parseVideo(`https://www.youtube.com/live/${id}?si=abc`)).toEqual({ id, t: 0 });
    expect(parseVideo(`https://m.youtube.com/shorts/${id}`)).toEqual({ id, t: 0 });
    expect(parseVideo(`https://www.youtube-nocookie.com/embed/${id}?start=5`)).toEqual({ id, t: 5 });
    expect(parseVideo(id)).toEqual({ id, t: 0 });
  });

  it("refuses anything that is not a YouTube video", () => {
    for (const bad of [
      "",
      "hello",
      "https://example.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/watch?v=short",
      "https://www.youtube.com/@channel",
      "javascript:alert(1)//youtube.com/watch?v=dQw4w9WgXcQ",
    ])
      expect(parseVideo(bad), bad).toBeUndefined();
  });
});

describe("clock", () => {
  it("writes and reads times", () => {
    expect(clock(754)).toBe("12:34");
    expect(clock(4325)).toBe("1:12:05");
    expect(readClock("12:41")).toBe(761);
    expect(readClock("1:02:03")).toBe(3723);
    expect(readClock("90")).toBe(90);
    expect(readClock("1:x")).toBeUndefined();
  });
});
