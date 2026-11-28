import { describe, expect, it, vi } from "vitest";

import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { PreparedAudio, SpeechAudio } from "@/speech/audio";
import { createFixtureProvider } from "@/speech/fixture";
import { createNoneProvider, selectSpeechProvider } from "@/speech/index";
import {
  cleanKeyterms,
  commonLang,
  createSarvamProvider,
  joinTranscripts,
  langOfSarvamCode,
  SARVAM_AUTO_LANGUAGE,
  type SarvamProviderOptions,
} from "@/speech/sarvam";

type FetchFn = typeof fetch;

function fakeAudio(chunks: string[], processed = true): SpeechAudio & { cleaned: number } {
  const audio = {
    cleaned: 0,
    async prepare(): Promise<PreparedAudio> {
      return {
        chunks,
        processed,
        cleanup: async () => {
          audio.cleaned += 1;
        },
      };
    },
  };
  return audio;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const ok = (transcript: string) => json(200, { request_id: "r1", transcript, language_code: "te-IN" });

const sarvamError = (status: number, code: string, message = code) =>
  json(status, { error: { message, code, request_id: "r1" } });

function provider(fetchImpl: FetchFn, extra: Partial<SarvamProviderOptions> = {}) {
  const audio = extra.audio ?? fakeAudio(["/tmp/a.wav"]);
  return createSarvamProvider({
    apiKey: "test-key",
    mode: "codemix",
    fetch: fetchImpl,
    audio,
    readFile: async () => new Uint8Array([82, 73, 70, 70]),
    retryDelayMs: 0,
    ...extra,
  });
}

async function expectAppError(promise: Promise<unknown>, code: string, message?: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
  if (message) expect((error as AppError).message).toMatch(message);
}

describe("Sarvam language detection", () => {
  const heardIn = (transcript: string, code: string | null) =>
    json(200, { request_id: "r1", transcript, language_code: code, language_probability: 0.93 });

  it('asks Sarvam to detect the language for lang "auto" and reports the one heard', async () => {
    const forms: FormData[] = [];
    const fetchMock = vi.fn<FetchFn>(async (_url, init) => {
      forms.push(init?.body as FormData);
      return heardIn("चावल दो किलो", "hi-IN");
    });
    const result = await provider(fetchMock).transcribe("/x.wav", { lang: "auto" });
    expect(forms[0]?.get("language_code")).toBe(SARVAM_AUTO_LANGUAGE);
    expect(result).toEqual({ text: "चावल दो किलो", lang: "hi" });
  });

  it("reports no language for one the app does not have, or when none was detected", async () => {
    const tamil = vi.fn<FetchFn>(async () => heardIn("அரிசி", "ta-IN"));
    expect((await provider(tamil).transcribe("/x.wav", { lang: "auto" })).lang).toBeNull();
    const none = vi.fn<FetchFn>(async () => heardIn("rice", null));
    expect((await provider(none).transcribe("/x.wav", { lang: "auto" })).lang).toBeNull();
  });

  it("takes the language most parts of a long recording were heard in", async () => {
    const answers = [heardIn("rice two", "en-IN"), heardIn("కంది పప్పు", "te-IN"), heardIn("పంచదార", "te-IN")];
    const fetchMock = vi.fn<FetchFn>(async () => answers.shift() as Response);
    const audio = fakeAudio(["/a.wav", "/b.wav", "/c.wav"]);
    const result = await provider(fetchMock, { audio }).transcribe("/long.m4a", { lang: "auto" });
    expect(result.lang).toBe("te");
  });

  it("maps codes and picks the common language, earliest first on a tie", () => {
    expect(langOfSarvamCode("te-IN")).toBe("te");
    expect(langOfSarvamCode("EN-in")).toBe("en");
    expect(langOfSarvamCode("kn-IN")).toBeNull();
    expect(langOfSarvamCode(undefined)).toBeNull();
    expect(commonLang(["hi", "te"])).toBe("hi");
    expect(commonLang([null, "en", null])).toBe("en");
    expect(commonLang([])).toBeNull();
  });
});

describe("Sarvam request shape", () => {
  it("posts multipart to the speech-to-text endpoint with the key header and fields", async () => {
    const fetchMock = vi.fn<FetchFn>(async () => ok("  కంది పప్పు పది కిలోలు  "));
    const result = await provider(fetchMock).transcribe("/uploads/note.opus", {
      lang: "te",
      keyterms: ["Kandi pappu", "kandi pappu", " Rice ", "", "x".repeat(65), "నూనె"],
    });
    expect(result).toEqual({ text: "కంది పప్పు పది కిలోలు", lang: "te" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.sarvam.ai/speech-to-text");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ "api-subscription-key": "test-key" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    const form = init?.body as FormData;
    expect(form.get("model")).toBe("saaras:v4");
    expect(form.get("mode")).toBe("codemix");
    expect(form.get("language_code")).toBe("te-IN");
    expect(JSON.parse(form.get("keyterms") as string)).toEqual(["Kandi pappu", "Rice", "నూనె"]);
    const file = form.get("file") as File;
    expect(file.name).toBe("a.wav");
    expect(file.type).toBe("audio/wav");
    expect(file.size).toBe(4);
  });

  it("maps each language and the chosen mode, and omits keyterms when there are none", async () => {
    const forms: FormData[] = [];
    const fetchMock = vi.fn<FetchFn>(async (_url, init) => {
      forms.push(init?.body as FormData);
      return ok("text");
    });
    const p = provider(fetchMock, { mode: "verbatim" });
    await p.transcribe("/x.wav", { lang: "hi" });
    await p.transcribe("/x.wav", { lang: "en", keyterms: [] });
    await p.transcribe("/x.wav", { lang: "te" });
    expect(forms.map((f) => f.get("language_code"))).toEqual(["hi-IN", "en-IN", "te-IN"]);
    expect(forms.every((f) => f.get("mode") === "verbatim")).toBe(true);
    expect(forms.every((f) => f.get("keyterms") === null)).toBe(true);
  });

  it("caps keyterms at 50 unique terms of at most 64 characters", () => {
    const many = Array.from({ length: 80 }, (_, i) => `item ${i}`);
    const cleaned = cleanKeyterms([...many, "y".repeat(64)]);
    expect(cleaned).toHaveLength(50);
    expect(cleaned[0]).toBe("item 0");
    expect(cleanKeyterms(["y".repeat(64), "z".repeat(65)])).toEqual(["y".repeat(64)]);
  });
});

describe("Sarvam chunking", () => {
  it("joins chunk text in spoken order even when chunks finish out of order, 3 at a time", async () => {
    const chunks = ["/t/c0.wav", "/t/c1.wav", "/t/c2.wav", "/t/c3.wav", "/t/c4.wav"];
    const delays = [50, 10, 30, 5, 1];
    let inFlight = 0;
    let maxInFlight = 0;
    const finished: number[] = [];
    const fetchMock = vi.fn<FetchFn>(async (_url, init) => {
      const name = ((init?.body as FormData).get("file") as File).name;
      const index = Number(name.slice(1, 2));
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, delays[index]));
      inFlight -= 1;
      finished.push(index);
      return ok(index === 2 ? "   " : ` part${index}\n `);
    });
    const audio = fakeAudio(chunks);
    const result = await provider(fetchMock, { audio }).transcribe("/u/long.m4a", { lang: "en" });
    expect(result.text).toBe("part0 part1 part3 part4");
    expect(finished).not.toEqual([0, 1, 2, 3, 4]);
    expect(maxInFlight).toBe(3);
    expect(audio.cleaned).toBe(1);
  });

  it("joinTranscripts trims and collapses whitespace", () => {
    expect(joinTranscripts([" a  b ", "", "\nc\t"])).toBe("a b c");
  });
});

describe("Sarvam retries", () => {
  it("retries a chunk once on 503 and succeeds", async () => {
    const fetchMock = vi
      .fn<FetchFn>()
      .mockResolvedValueOnce(sarvamError(503, "internal_server_error"))
      .mockResolvedValueOnce(ok("rice rendu"));
    expect(await provider(fetchMock).transcribe("/x.wav", { lang: "te" })).toEqual({
      text: "rice rendu",
      lang: "te",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries once on a network error, then fails with SPEECH_FAILED", async () => {
    const fetchMock = vi.fn<FetchFn>(async () => {
      throw new TypeError("fetch failed");
    });
    await expectAppError(
      provider(fetchMock).transcribe("/x.wav", { lang: "te" }),
      "SPEECH_FAILED",
      /reach Sarvam/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries once on 429 rate limit, then reports it", async () => {
    const fetchMock = vi.fn<FetchFn>(async () => sarvamError(429, "rate_limit_exceeded_error"));
    await expectAppError(
      provider(fetchMock).transcribe("/x.wav", { lang: "te" }),
      "SPEECH_FAILED",
      /too many requests/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops the other chunks after one chunk fails for good", async () => {
    const fetchMock = vi.fn<FetchFn>(async (_url, init) => {
      const name = ((init?.body as FormData).get("file") as File).name;
      if (name === "c0.wav") return sarvamError(403, "invalid_api_key_error");
      return ok("x");
    });
    const audio = fakeAudio(["/t/c0.wav", "/t/c1.wav", "/t/c2.wav", "/t/c3.wav", "/t/c4.wav", "/t/c5.wav"]);
    await expectAppError(
      provider(fetchMock, { audio }).transcribe("/u.m4a", { lang: "te" }),
      "SPEECH_FAILED",
    );
    expect(fetchMock.mock.calls.length).toBeLessThan(6);
    expect(audio.cleaned).toBe(1);
  });
});

describe("Sarvam error mapping", () => {
  it("bad key => SPEECH_FAILED naming SARVAM_API_KEY, no retry", async () => {
    const fetchMock = vi.fn<FetchFn>(async () =>
      sarvamError(403, "invalid_api_key_error", "Invalid API key"),
    );
    await expectAppError(
      provider(fetchMock).transcribe("/x.wav", { lang: "te" }),
      "SPEECH_FAILED",
      /invalid_api_key_error.*SARVAM_API_KEY/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("authentication_error is treated as a bad key", async () => {
    const fetchMock = vi.fn<FetchFn>(async () => sarvamError(401, "authentication_error"));
    await expectAppError(
      provider(fetchMock).transcribe("/x.wav", { lang: "te" }),
      "SPEECH_FAILED",
      /SARVAM_API_KEY/,
    );
  });

  it("quota => SPEECH_FAILED naming the credits, no retry even though it is a 429", async () => {
    const fetchMock = vi.fn<FetchFn>(async () => sarvamError(429, "insufficient_quota_error"));
    await expectAppError(
      provider(fetchMock).transcribe("/x.wav", { lang: "te" }),
      "SPEECH_FAILED",
      /credits are used up \(insufficient_quota_error\)/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("5xx twice => SPEECH_FAILED with the status", async () => {
    const fetchMock = vi.fn<FetchFn>(async () => sarvamError(500, "internal_server_error"));
    await expectAppError(
      provider(fetchMock).transcribe("/x.wav", { lang: "te" }),
      "SPEECH_FAILED",
      /HTTP 500/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a request over the timeout => SPEECH_FAILED", async () => {
    const fetchMock = vi.fn<FetchFn>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    await expectAppError(
      provider(fetchMock, { timeoutMs: 20 }).transcribe("/x.wav", { lang: "te" }),
      "SPEECH_FAILED",
      /60 seconds/,
    );
  });

  it("a length rejection without ffmpeg => AUDIO_FAILED", async () => {
    const fetchMock = vi.fn<FetchFn>(async () =>
      sarvamError(400, "invalid_request_error", "Audio duration exceeds the maximum of 30 seconds"),
    );
    await expectAppError(
      provider(fetchMock, { audio: fakeAudio(["/u/long.opus"], false) }).transcribe("/u/long.opus", {
        lang: "te",
      }),
      "AUDIO_FAILED",
      /ffmpeg/,
    );
  });

  it("other 4xx => SPEECH_FAILED with Sarvam's message", async () => {
    const fetchMock = vi.fn<FetchFn>(async () =>
      sarvamError(400, "invalid_request_error", "Unsupported audio format"),
    );
    await expectAppError(
      provider(fetchMock).transcribe("/x.wav", { lang: "te" }),
      "SPEECH_FAILED",
      /Unsupported audio format/,
    );
  });

  it("never puts the API key into an error message, even when Sarvam echoes it", async () => {
    const echo = vi.fn<FetchFn>(async () =>
      sarvamError(400, "invalid_request_error", "bad header test-key here"),
    );
    const error = await provider(echo)
      .transcribe("/x.wav", { lang: "te" })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).message).not.toContain("test-key");
    const network = vi.fn<FetchFn>(async () => {
      throw new TypeError("connect failed for test-key");
    });
    const failed = await provider(network)
      .transcribe("/x.wav", { lang: "te" })
      .catch((e: unknown) => e);
    expect(JSON.stringify(failed) + String(failed)).not.toContain("test-key");
  });

  it("a 200 without a transcript => SPEECH_FAILED", async () => {
    const fetchMock = vi.fn<FetchFn>(async () => json(200, { request_id: "r" }));
    await expectAppError(provider(fetchMock).transcribe("/x.wav", { lang: "te" }), "SPEECH_FAILED");
  });

  it("an empty transcript overall => NOTHING_HEARD", async () => {
    const fetchMock = vi.fn<FetchFn>(async () => ok("   "));
    await expectAppError(
      provider(fetchMock, { audio: fakeAudio(["/a.wav", "/b.wav"]) }).transcribe("/x.wav", { lang: "te" }),
      "NOTHING_HEARD",
    );
  });
});

describe("other speech providers", () => {
  it("none => KEY_NOT_SET", async () => {
    const none = createNoneProvider();
    expect(none.name).toBe("none");
    await expectAppError(none.transcribe("/x.ogg", { lang: "te" }), "KEY_NOT_SET", /SARVAM_API_KEY/);
  });

  it("fixture returns the stored transcript, KEY_NOT_SET for unknown audio", async () => {
    const fixture = createFixtureProvider((p) => (p.endsWith("sample-1.ogg") ? " Rice 2\nOil " : null));
    expect(fixture.name).toBe("fixture");
    expect(await fixture.transcribe("/seed/samples/sample-1.ogg", { lang: "te" })).toEqual({
      text: "Rice 2 Oil",
    });
    await expectAppError(fixture.transcribe("/uploads/other.ogg", { lang: "te" }), "KEY_NOT_SET");
  });

  it("selectSpeechProvider picks sarvam only when a key is set", () => {
    expect(selectSpeechProvider(getEnv({})).name).toBe("none");
    expect(selectSpeechProvider(getEnv({ SARVAM_API_KEY: "your-sarvam-key-here" })).name).toBe("none");
    expect(selectSpeechProvider(getEnv({ SARVAM_API_KEY: "sk_test" })).name).toBe("sarvam");
  });
});
