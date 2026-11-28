/**
 * One real speech-to-text call through the app's own Sarvam provider, to confirm the key works.
 *
 *   npm run check:sarvam -- <audio file> [te|hi|en|auto] [keyterm,keyterm,...]
 *
 * `auto` asks Sarvam to detect the language, as the app does for a new order; the language it
 * heard is printed.
 *
 * Reads SARVAM_API_KEY from the environment or `.env`. The key is never printed. Each run spends
 * a little Sarvam credit (about 17 paise for a 20-second clip).
 */
import path from "node:path";
import { isLang } from "@/i18n/index";
import { getEnv } from "@/lib/env";
import { isAppError } from "@/lib/errors";
import { selectSpeechProvider } from "@/speech";

async function main(): Promise<void> {
  const [file, langArg = "te", keytermsArg = ""] = process.argv.slice(2);
  if (!file || !(isLang(langArg) || langArg === "auto")) {
    console.error("Usage: npm run check:sarvam -- <audio file> [te|hi|en|auto] [keyterm,keyterm,...]");
    process.exitCode = 1;
    return;
  }

  const env = getEnv();
  if (!env.sarvamApiKey) {
    console.error("SARVAM_API_KEY is not set. Put it in .env (see .env.example).");
    process.exitCode = 1;
    return;
  }

  const provider = selectSpeechProvider(env);
  const keyterms = keytermsArg
    .split(",")
    .map((term) => term.trim())
    .filter(Boolean);

  const started = performance.now();
  const { text, lang } = await provider.transcribe(path.resolve(file), { lang: langArg, keyterms });
  const seconds = ((performance.now() - started) / 1000).toFixed(1);

  console.log(`provider:   ${provider.name} (mode ${env.sarvamMode})`);
  console.log(
    `language:   ${langArg}${langArg === "auto" ? ` (heard: ${lang ?? "not one of te, hi, en"})` : ""}`,
  );
  console.log(`took:       ${seconds} s`);
  console.log(`transcript: ${text}`);
}

main().catch((error: unknown) => {
  console.error(isAppError(error) ? `${error.code}: ${error.message}` : error);
  process.exitCode = 1;
});
