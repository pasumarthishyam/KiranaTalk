/**
 * The only place that reads `process.env`. Every variable is optional (rule R5):
 * with nothing set, the app runs in demo mode on the fixture and rules providers.
 */
export interface Env {
  sarvamApiKey: string | null;
  sarvamMode: "codemix" | "transcribe" | "verbatim";
  anthropicApiKey: string | null;
  anthropicModel: string;
  rateStaleDays: number;
  dataDir: string;
  /** Full path to an ffmpeg binary, for machines where it is not on PATH. */
  ffmpegPath: string | null;
  /**
   * The public origin of the deployed app ("https://kirana.example.com"). Used for absolute links
   * in page metadata, `robots.txt`, the sitemap and `llms.txt`. When it is not set those are built
   * from the `Host` header of each request.
   */
  publicBaseUrl: string | null;
}

/** `.env.example` placeholders such as "your-sarvam-key-here" count as "not set". */
const PLACEHOLDER = /^your-.*-here$/i;

function key(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed || PLACEHOLDER.test(trimmed)) return null;
  return trimmed;
}

/**
 * The origin of an http(s) address ("https://kirana.example.com"), or null. The app is served from
 * the root of its host, so a path in the value is dropped. The `.env.example` placeholder
 * ("https://your-live-link-here") and anything that is not a web address count as "not set".
 */
function publicUrl(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.hostname.startsWith("your-")) return null;
  return url.origin;
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getEnv(source: Record<string, string | undefined> = process.env): Env {
  const mode = source.SARVAM_MODE;
  return {
    sarvamApiKey: key(source.SARVAM_API_KEY),
    sarvamMode: mode === "transcribe" || mode === "verbatim" ? mode : "codemix",
    anthropicApiKey: key(source.ANTHROPIC_API_KEY),
    anthropicModel: source.ANTHROPIC_MODEL?.trim() || "claude-haiku-5-5",
    rateStaleDays: positiveInt(source.RATE_STALE_DAYS, 3),
    dataDir: source.DATA_DIR?.trim() || "./data",
    ffmpegPath: source.FFMPEG_PATH?.trim() || null,
    publicBaseUrl: publicUrl(source.PUBLIC_BASE_URL),
  };
}
