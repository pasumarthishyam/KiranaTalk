import { describe, expect, it, vi } from "vitest";

import { AppError } from "@/lib/errors";
import {
  ALLOWED_AUDIO_EXTENSIONS,
  createAudioPipeline,
  findFfmpeg,
  MAX_CHUNK_SEC,
  MAX_UPLOAD_BYTES,
  parseDurationSec,
  parseSilences,
  planChunks,
  type Run,
  validateUpload,
} from "@/speech/audio";

function expectValidPlan(plan: { start: number; end: number }[], duration: number) {
  expect(plan[0]?.start).toBe(0);
  expect(plan.at(-1)?.end).toBe(duration);
  for (const [i, chunk] of plan.entries()) {
    expect(chunk.end - chunk.start).toBeLessThanOrEqual(MAX_CHUNK_SEC);
    expect(chunk.end).toBeGreaterThan(chunk.start);
    if (i > 0) expect(chunk.start).toBeLessThanOrEqual(plan[i - 1]!.end); // no gaps
  }
}

describe("planChunks", () => {
  it("keeps a short clip whole", () => {
    expect(planChunks(12.5, [])).toEqual([{ start: 0, end: 12.5 }]);
    expect(planChunks(28, [])).toEqual([{ start: 0, end: 28 }]);
  });

  it("cuts a 2-minute clip at the latest pause before 25 s each time", () => {
    const silences = [
      { start: 9, end: 9.6 },
      { start: 21.8, end: 22.6 }, // latest before 25 -> cut at 22.2
      { start: 26, end: 27 }, // past 25 from chunk start, ignored for chunk 1
      { start: 44, end: 45 }, // 22.2 + 25 = 47.2 -> cut at 44.5
      { start: 66.5, end: 67.5 }, // 44.5 + 25 = 69.5 -> cut at 67
      { start: 90, end: 91 }, // 67 + 25 = 92 -> cut at 90.5
    ];
    const plan = planChunks(118, silences);
    expect(plan).toEqual([
      { start: 0, end: 22.2 },
      { start: 22.2, end: 44.5 },
      { start: 44.5, end: 67 },
      { start: 67, end: 90.5 },
      { start: 90.5, end: 118 }, // 27.5 s left: fits in one chunk
    ]);
    expectValidPlan(plan, 118);
    // With 2 s more, the tail needs one hard cut.
    expect(planChunks(120, silences).slice(-2)).toEqual([
      { start: 90.5, end: 115.5 },
      { start: 114.5, end: 120 },
    ]);
  });

  it("falls back to hard 25 s cuts with 1 s overlap when there are no pauses", () => {
    const plan = planChunks(60, []);
    expect(plan).toEqual([
      { start: 0, end: 25 },
      { start: 24, end: 49 },
      { start: 48, end: 60 },
    ]);
    expectValidPlan(plan, 60);
  });

  it("ignores a pause that is too early and hard-cuts instead", () => {
    const plan = planChunks(40, [{ start: 1.5, end: 2.5 }]);
    expect(plan).toEqual([
      { start: 0, end: 25 },
      { start: 24, end: 40 },
    ]);
  });

  it("cuts inside a pause that straddles the 25 s mark, never past it", () => {
    const plan = planChunks(45, [{ start: 24, end: 30 }]);
    expect(plan[0]).toEqual({ start: 0, end: 25 });
    expectValidPlan(plan, 45);
  });

  it("keeps every chunk at most 28 s for long, awkward inputs", () => {
    const silences = Array.from({ length: 40 }, (_, i) => ({ start: i * 7.3 + 3, end: i * 7.3 + 3.5 }));
    expectValidPlan(planChunks(299.9, silences), 299.9);
    expectValidPlan(planChunks(299.9, []), 299.9);
  });

  it("splits 28.1 s into a hard 25 s cut and a short overlapping tail", () => {
    expect(planChunks(28.1, [])).toEqual([
      { start: 0, end: 25 },
      { start: 24, end: 28.1 },
    ]);
  });

  it("does not cut inside silence that is only at the very start", () => {
    const plan = planChunks(45, [{ start: 0, end: 4 }]);
    expect(plan).toEqual([
      { start: 0, end: 25 },
      { start: 24, end: 45 },
    ]);
  });

  it("plans a 5-minute clip in order with no chunk over 28 s and no gaps", () => {
    const silences = [
      { start: 0, end: 1.2 },
      ...Array.from({ length: 12 }, (_, i) => ({ start: i * 23 + 19, end: i * 23 + 19.8 })),
    ];
    const plan = planChunks(300, silences);
    expectValidPlan(plan, 300);
    expect(plan.every((chunk, i) => i === 0 || chunk.start > plan[i - 1]!.start)).toBe(true);
    expectValidPlan(planChunks(300, []), 300);
    expect(planChunks(300, [])).toHaveLength(13);
  });

  it("returns nothing for a zero-length clip", () => {
    expect(planChunks(0, [])).toEqual([]);
  });
});

describe("ffmpeg output parsing", () => {
  it("reads the duration header, or the last time= when the header is N/A", () => {
    expect(parseDurationSec("  Duration: 00:01:02.34, start: 0.000000")).toBeCloseTo(62.34);
    expect(
      parseDurationSec("Duration: N/A\nsize=1 time=00:00:10.00\nsize=2 time=00:00:31.50 bitrate"),
    ).toBeCloseTo(31.5);
    expect(parseDurationSec("nothing here")).toBeNull();
  });

  it("parses silencedetect lines, closing a trailing silence at the end", () => {
    const stderr = [
      "[silencedetect @ 0x1] silence_start: 3.2",
      "[silencedetect @ 0x1] silence_end: 4.1 | silence_duration: 0.9",
      "[silencedetect @ 0x1] silence_start: 58.7",
    ].join("\n");
    expect(parseSilences(stderr, 60)).toEqual([
      { start: 3.2, end: 4.1 },
      { start: 58.7, end: 60 },
    ]);
  });
});

describe("validateUpload", () => {
  it("accepts every allowed extension", () => {
    for (const ext of ALLOWED_AUDIO_EXTENSIONS) {
      expect(validateUpload(`note${ext.toUpperCase()}`, 1000, "audio/ogg")).toBe(ext);
    }
    expect(validateUpload("PTT-2026.opus", 5000, "")).toBe(".opus");
    expect(validateUpload("rec.webm", 5000, "audio/webm;codecs=opus")).toBe(".webm");
    expect(validateUpload("clip.mp4", 5000, "video/mp4")).toBe(".mp4");
  });

  it("refuses other types with AUDIO_UNSUPPORTED", () => {
    expect(() => validateUpload("bill.pdf", 10, "application/pdf")).toThrow(
      expect.objectContaining({ code: "AUDIO_UNSUPPORTED" }),
    );
    expect(() => validateUpload("noext", 10, "audio/ogg")).toThrow(AppError);
    expect(() => validateUpload("fake.mp3", 10, "image/png")).toThrow(
      expect.objectContaining({ code: "AUDIO_UNSUPPORTED" }),
    );
    expect(() => validateUpload("empty.ogg", 0, "audio/ogg")).toThrow(
      expect.objectContaining({ code: "AUDIO_UNSUPPORTED" }),
    );
  });

  it("refuses files over 25 MB with AUDIO_TOO_LARGE", () => {
    expect(validateUpload("ok.mp3", MAX_UPLOAD_BYTES, "audio/mpeg")).toBe(".mp3");
    expect(() => validateUpload("big.mp3", MAX_UPLOAD_BYTES + 1, "audio/mpeg")).toThrow(
      expect.objectContaining({ code: "AUDIO_TOO_LARGE" }),
    );
  });
});

describe("findFfmpeg", () => {
  it("prefers FFMPEG_PATH, then ffmpeg on PATH, else null", async () => {
    const run = vi.fn<Run>(async (cmd) => {
      if (cmd === "/opt/ffmpeg") return { code: 0, stdout: "ffmpeg version 7", stderr: "" };
      throw Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" });
    });
    expect(await findFfmpeg({ run, ffmpegPath: "/opt/ffmpeg" })).toBe("/opt/ffmpeg");
    expect(await findFfmpeg({ run, ffmpegPath: "/missing" })).toBeNull();

    const onPath = vi.fn<Run>(async (cmd) =>
      cmd === "ffmpeg" ? { code: 0, stdout: "", stderr: "" } : { code: 1, stdout: "", stderr: "" },
    );
    expect(await findFfmpeg({ run: onPath, ffmpegPath: "/bad" })).toBe("ffmpeg");
  });
});

describe("createAudioPipeline", () => {
  it("sends the file untouched as one chunk when ffmpeg is missing", async () => {
    const run = vi.fn<Run>(async () => {
      throw new Error("spawn ENOENT");
    });
    const prepared = await createAudioPipeline({ run }).prepare("/uploads/note.opus");
    expect(prepared).toMatchObject({ chunks: ["/uploads/note.opus"], processed: false });
    await prepared.cleanup();
  });

  it("normalises, probes, and splits a long clip using only the injected runner", async () => {
    const calls: string[][] = [];
    const run = vi.fn<Run>(async (_cmd, args) => {
      calls.push(args);
      if (args.includes("-version")) return { code: 0, stdout: "ffmpeg", stderr: "" };
      if (args.some((a) => a.startsWith("silencedetect"))) {
        return { code: 0, stdout: "", stderr: "Duration: 00:01:00.00\nsilence_start: 20\nsilence_end: 21\n" };
      }
      if (args.includes("null")) return { code: 0, stdout: "", stderr: "Duration: 00:01:00.00, start: 0" };
      return { code: 0, stdout: "", stderr: "" };
    });
    const prepared = await createAudioPipeline({ run, ffmpegPath: "ffmpeg" }).prepare("/uploads/call.m4a");
    expect(prepared.processed).toBe(true);
    // 0-20.5 (pause), 20.5-45.5 (hard), 44.5-60
    expect(prepared.chunks).toHaveLength(3);
    expect(prepared.chunks[0]).toMatch(/chunk-000\.wav$/);
    const normalise = calls.find((a) => a.includes("/uploads/call.m4a"))!;
    expect(normalise).toEqual(expect.arrayContaining(["-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le"]));
    const firstSplit = calls.find((a) => a.at(-1)?.endsWith("chunk-000.wav"))!;
    expect(firstSplit.slice(firstSplit.indexOf("-ss"), firstSplit.indexOf("-ss") + 4)).toEqual([
      "-ss",
      "0.000",
      "-t",
      "20.500",
    ]);
    await prepared.cleanup();
  });

  it("keeps a short clip as one normalised chunk", async () => {
    const run = vi.fn<Run>(async (_cmd, args) =>
      args.includes("null")
        ? { code: 0, stdout: "", stderr: "Duration: 00:00:12.00" }
        : { code: 0, stdout: "", stderr: "" },
    );
    const prepared = await createAudioPipeline({ run }).prepare("/uploads/short.ogg");
    expect(prepared.chunks).toHaveLength(1);
    expect(prepared.chunks[0]).toMatch(/normalised\.wav$/);
    await prepared.cleanup();
  });
});
