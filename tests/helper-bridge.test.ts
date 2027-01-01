import { describe, expect, it } from "vitest";
import { parseHelperLine } from "../src/main/helper-bridge";

describe("parseHelperLine", () => {
  it("parses valid JSON helper events", () => {
    expect(parseHelperLine('{"event":"fn_down","ts":123}')).toEqual({ event: "fn_down", ts: 123 });
    expect(parseHelperLine('{"event":"level","rms":0.5}\n')).toEqual({ event: "level", rms: 0.5 });
  });

  it("returns null for empty, malformed, or non-event lines", () => {
    expect(parseHelperLine("")).toBeNull();
    expect(parseHelperLine("not-json")).toBeNull();
    expect(parseHelperLine('{"foo":"bar"}')).toBeNull();
  });
});
