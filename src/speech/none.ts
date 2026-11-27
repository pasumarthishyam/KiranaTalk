import type { SpeechProvider } from "@/engine/types";
import { AppError } from "@/lib/errors";

export const SPEECH_KEY_NOT_SET_MESSAGE = "Speech key not set. Add SARVAM_API_KEY to transcribe audio files.";

/** Used when no speech key is set: a normal, typed answer the UI shows as a message (spec 5). */
export function createNoneProvider(): SpeechProvider {
  return {
    name: "none",
    async transcribe() {
      throw new AppError("KEY_NOT_SET", SPEECH_KEY_NOT_SET_MESSAGE);
    },
  };
}
