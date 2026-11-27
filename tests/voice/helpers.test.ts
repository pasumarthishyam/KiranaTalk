import { describe, expect, it } from "vitest";
import {
  MAX_CAPTURE_MS,
  assembleTranscript,
  clamp01,
  extensionForMimeType,
  fakeLevel,
  formatClock,
  joinSegments,
  levelFromTimeDomain,
  mergeRepeated,
  pickRecorderMimeType,
  smoothLevel,
  type ResultLike,
  type ResultListLike,
} from "@/voice/helpers";

function result(transcript: string, isFinal: boolean): ResultLike {
  return { isFinal, length: 1, 0: { transcript } };
}

function list(...results: ResultLike[]): ResultListLike {
  const out: { length: number; [index: number]: ResultLike } = { length: results.length };
  results.forEach((r, i) => {
    out[i] = r;
  });
  return out;
}

describe("joinSegments", () => {
  it("joins with one space and normalises whitespace", () => {
    expect(joinSegments("  bellam  oka kilo ", "\n pappu   rendu ")).toBe("bellam oka kilo pappu rendu");
  });

  it("returns the other side when one side is empty", () => {
    expect(joinSegments("", "rice")).toBe("rice");
    expect(joinSegments("rice", "   ")).toBe("rice");
    expect(joinSegments("", "")).toBe("");
  });

  it("keeps a repeated phrase across sessions, because it is real speech", () => {
    expect(joinSegments("oka kilo", "oka kilo")).toBe("oka kilo oka kilo");
  });
});

describe("mergeRepeated", () => {
  it("absorbs an exact repeat, ignoring case and spacing", () => {
    expect(mergeRepeated("Rice one kg", "rice  one kg")).toBe("Rice one kg");
  });

  it("takes the longer text when the next result repeats the utterance so far", () => {
    expect(mergeRepeated("rice one", "rice one kg sugar")).toBe("rice one kg sugar");
  });

  it("absorbs a long phrase (3+ words) already at the end", () => {
    expect(mergeRepeated("sugar two kg rice one kg", "rice one kg")).toBe("sugar two kg rice one kg");
  });

  it("keeps a short phrase at the end, which may be real speech", () => {
    expect(mergeRepeated("rice one kg", "one kg")).toBe("rice one kg one kg");
  });

  it("only treats a prefix as a repeat when it ends on a whole word", () => {
    expect(mergeRepeated("2", "25 kg")).toBe("2 25 kg");
    expect(mergeRepeated("rice 2", "rice 25 kg")).toBe("rice 2 rice 25 kg");
    expect(mergeRepeated("rice 2", "rice 2 kg")).toBe("rice 2 kg");
  });

  it("only absorbs an end repeat that starts on a whole word", () => {
    expect(mergeRepeated("sugar two kgrice one kg", "rice one kg")).toBe(
      "sugar two kgrice one kg rice one kg",
    );
  });

  it("appends unrelated text", () => {
    expect(mergeRepeated("rice one kg", "dal two kg")).toBe("rice one kg dal two kg");
  });

  it("handles empty sides", () => {
    expect(mergeRepeated("", " dal ")).toBe("dal");
    expect(mergeRepeated("dal", "")).toBe("dal");
  });

  it("works on Telugu and Devanagari text", () => {
    expect(mergeRepeated("కంది పప్పు", "కంది పప్పు ఒక కిలో")).toBe("కంది పప్పు ఒక కిలో");
    expect(mergeRepeated("चीनी दो किलो", "चीनी दो किलो")).toBe("चीनी दो किलो");
  });
});

describe("assembleTranscript", () => {
  it("separates final and interim text", () => {
    const out = assembleTranscript(list(result("rice one kg", true), result("dal", false)));
    expect(out).toEqual({ final: "rice one kg", interim: "dal" });
  });

  it("absorbs Android's duplicated final results", () => {
    const out = assembleTranscript(
      list(result("rice one kg", true), result("rice one kg", true), result("rice one kg", true)),
    );
    expect(out.final).toBe("rice one kg");
  });

  it("absorbs Android's cumulative results (each one the utterance so far)", () => {
    const out = assembleTranscript(
      list(result("rice", true), result("rice one", true), result("rice one kg sugar two", true)),
    );
    expect(out.final).toBe("rice one kg sugar two");
  });

  it("joins genuinely separate final results in order", () => {
    const out = assembleTranscript(list(result("rice one kg", true), result("toor dal two kg", true)));
    expect(out.final).toBe("rice one kg toor dal two kg");
  });

  it("skips empty, blank and missing results", () => {
    const sparse: ResultListLike = {
      length: 4,
      0: result("  ", true),
      2: { isFinal: true, length: 0 },
      3: result("oil", true),
    };
    expect(assembleTranscript(sparse)).toEqual({ final: "oil", interim: "" });
  });

  it("returns empty strings for an empty list", () => {
    expect(assembleTranscript(list())).toEqual({ final: "", interim: "" });
  });

  it("is idempotent when the same list is delivered again", () => {
    const results = list(result("rice one kg", true), result("dal", false));
    expect(assembleTranscript(results)).toEqual(assembleTranscript(results));
  });
});

describe("pickRecorderMimeType", () => {
  it("returns the first supported type in preference order", () => {
    expect(pickRecorderMimeType(() => true)).toBe("audio/webm;codecs=opus");
    expect(pickRecorderMimeType((type) => type === "audio/mp4")).toBe("audio/mp4");
  });

  it("returns an empty string when nothing is supported", () => {
    expect(pickRecorderMimeType(() => false)).toBe("");
  });

  it("treats a throwing check as unsupported", () => {
    expect(
      pickRecorderMimeType((type) => {
        if (type.startsWith("audio/webm")) throw new Error("unknown type");
        return type === "audio/ogg;codecs=opus";
      }),
    ).toBe("audio/ogg;codecs=opus");
  });
});

describe("extensionForMimeType", () => {
  it.each([
    ["audio/webm;codecs=opus", "webm"],
    ["audio/webm", "webm"],
    ["audio/mp4", "m4a"],
    ["AUDIO/MP4; codecs=mp4a.40.2", "m4a"],
    ["audio/aac", "m4a"],
    ["audio/x-m4a", "m4a"],
    ["audio/ogg;codecs=opus", "ogg"],
    ["audio/wav", "wav"],
    ["audio/x-wav", "wav"],
    ["audio/mpeg", "mp3"],
    ["", "webm"],
    ["video/quicktime", "webm"],
  ])("%s -> %s", (mime, ext) => {
    expect(extensionForMimeType(mime)).toBe(ext);
  });
});

describe("formatClock", () => {
  it.each([
    [0, "00:00"],
    [9.9, "00:09"],
    [75, "01:15"],
    [MAX_CAPTURE_MS / 1000, "05:00"],
    [3600, "60:00"],
    [-5, "00:00"],
    [Number.NaN, "00:00"],
    [Number.POSITIVE_INFINITY, "00:00"],
  ])("%s -> %s", (seconds, text) => {
    expect(formatClock(seconds)).toBe(text);
  });
});

describe("levelFromTimeDomain", () => {
  it("is 0 for silence and for an empty block", () => {
    expect(levelFromTimeDomain(new Uint8Array(512).fill(128))).toBe(0);
    expect(levelFromTimeDomain(new Uint8Array(0))).toBe(0);
  });

  it("ignores room noise below the floor", () => {
    const noise = Uint8Array.from({ length: 512 }, (_, i) => (i % 2 ? 129 : 127));
    expect(levelFromTimeDomain(noise)).toBe(0);
  });

  it("rises with loudness and stays within 0..1", () => {
    const wave = (amplitude: number) =>
      Uint8Array.from({ length: 512 }, (_, i) => Math.round(128 + amplitude * Math.sin(i / 8)));
    const quiet = levelFromTimeDomain(wave(10));
    const loud = levelFromTimeDomain(wave(60));
    const clipped = levelFromTimeDomain(wave(127));
    expect(quiet).toBeGreaterThan(0);
    expect(loud).toBeGreaterThan(quiet);
    expect(clipped).toBeLessThanOrEqual(1);
  });
});

describe("smoothLevel", () => {
  it("rises faster than it falls", () => {
    const up = smoothLevel(0, 1);
    const down = 1 - smoothLevel(1, 0);
    expect(up).toBeGreaterThan(down);
  });

  it("stays within 0..1", () => {
    expect(smoothLevel(0.9, 5)).toBeLessThanOrEqual(1);
    expect(smoothLevel(0.1, -5)).toBeGreaterThanOrEqual(0);
  });
});

describe("fakeLevel and clamp01", () => {
  it("fakeLevel breathes inside a visible band", () => {
    for (let t = 0; t < 10_000; t += 37) {
      const v = fakeLevel(t);
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(0.5);
    }
  });

  it("clamp01 bounds values and maps non-finite to 0", () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(0.4)).toBe(0.4);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clamp01(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
