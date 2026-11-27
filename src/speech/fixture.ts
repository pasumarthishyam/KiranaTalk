import type { SpeechProvider } from "@/engine/types";
import { AppError } from "@/lib/errors";

import { SPEECH_KEY_NOT_SET_MESSAGE } from "./none";

/**
 * Sample orders carry a stored transcript in the seed data (spec 7.2), so "Try a sample order"
 * works with no key. Audio that is not a sample has no transcript and needs a real speech key.
 */
export function createFixtureProvider(lookup: (audioPath: string) => string | null): SpeechProvider {
  return {
    name: "fixture",
    async transcribe(audioPath) {
      const stored = lookup(audioPath);
      if (stored === null) {
        throw new AppError("KEY_NOT_SET", SPEECH_KEY_NOT_SET_MESSAGE);
      }
      const text = stored.replace(/\s+/g, " ").trim();
      if (!text) throw new AppError("NOTHING_HEARD", "This sample has no stored transcript.");
      return { text };
    },
  };
}
