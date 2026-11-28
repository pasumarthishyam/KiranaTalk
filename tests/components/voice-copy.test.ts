import { describe, expect, it } from "vitest";
import { tapToSpeakKey, voiceErrorKey } from "@/components/shared/voice";
import { translate } from "@/i18n";

describe("mic copy names the listening language in browser mode", () => {
  it("uses the language-specific no-words message only for browser voice typing", () => {
    expect(voiceErrorKey("nothing_heard", "browser")).toBe("voice.nothingHeardLanguage");
    expect(voiceErrorKey("nothing_heard", "record")).toBe("voice.nothingHeard");
    expect(voiceErrorKey("nothing_heard")).toBe("voice.nothingHeard");
    expect(voiceErrorKey("mic_blocked", "browser")).toBe("voice.micBlocked");
    expect(voiceErrorKey("speech_off", "browser")).toBe("voice.speechOff");
    expect(voiceErrorKey(null, "browser")).toBe("errors.SPEECH_FAILED");
  });

  it("captions the idle mic with the language only in browser mode", () => {
    expect(tapToSpeakKey("browser")).toBe("voice.tapToSpeakIn");
    expect(tapToSpeakKey("record")).toBe("voice.tapToSpeak");
  });

  it("says the language in each app language", () => {
    expect(translate("en", "voice.tapToSpeakIn")).toContain("English");
    expect(translate("te", "voice.tapToSpeakIn")).toContain("తెలుగు");
    expect(translate("hi", "voice.tapToSpeakIn")).toContain("हिन्दी");
    expect(translate("en", "voice.nothingHeardLanguage")).toContain("English");
    expect(translate("te", "voice.nothingHeardLanguage")).toContain("తెలుగు");
    expect(translate("hi", "voice.nothingHeardLanguage")).toContain("हिन्दी");
  });
});
