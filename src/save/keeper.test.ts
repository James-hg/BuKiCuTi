import { describe, expect, it } from "vitest";
import { goneOn } from "./keeper";

describe("goneOn", () => {
  it("forgets the time away and a lost save, but not that nothing can be saved", () => {
    const done = { awayMs: null, problem: null };
    expect(goneOn({ awayMs: 5000, problem: null })).toEqual(done);
    expect(goneOn({ awayMs: null, problem: "unreadable" })).toEqual(done);
    expect(goneOn({ awayMs: 5000, problem: "unavailable" })).toEqual({ ...done, problem: "unavailable" });
  });
});
