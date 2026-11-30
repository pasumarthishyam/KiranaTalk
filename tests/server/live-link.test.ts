import { describe, expect, it } from "vitest";
import { LIVE_URL } from "@/content/story";
import { getEnv } from "@/lib/env";
import { liveProviders } from "@/server/shop";

/** A copy with no speech key points at the live app, where both providers are switched on. */
describe("the live link on a copy without keys", () => {
  it("is offered when no key is set, as after `docker compose up` on a fresh clone", () => {
    expect(liveProviders(getEnv({}))).toEqual({
      speech: "browser",
      understanding: "rules",
      liveUrl: LIVE_URL,
    });
  });

  it("treats the .env.example placeholders as no keys", () => {
    const env = getEnv({
      SARVAM_API_KEY: "your-sarvam-key-here",
      ANTHROPIC_API_KEY: "your-anthropic-key-here",
      PUBLIC_BASE_URL: "https://your-live-link-here",
    });
    expect(liveProviders(env).liveUrl).toBe(LIVE_URL);
  });

  it("follows the speech key: a copy that transcribes voice notes does not send them elsewhere", () => {
    expect(liveProviders(getEnv({ ANTHROPIC_API_KEY: "sk-test" })).liveUrl).toBe(LIVE_URL);
    expect(liveProviders(getEnv({ SARVAM_API_KEY: "sk-test" })).liveUrl).toBeNull();
  });

  it("is left out when both keys are set", () => {
    const env = getEnv({ SARVAM_API_KEY: "sk-test", ANTHROPIC_API_KEY: "sk-test" });
    expect(liveProviders(env)).toEqual({ speech: "sarvam", understanding: "claude", liveUrl: null });
  });

  it("is left out on the live copy itself, so it never links to its own address", () => {
    expect(liveProviders(getEnv({ PUBLIC_BASE_URL: LIVE_URL })).liveUrl).toBeNull();
    expect(liveProviders(getEnv({ PUBLIC_BASE_URL: `${LIVE_URL}/` })).liveUrl).toBeNull();
  });
});
