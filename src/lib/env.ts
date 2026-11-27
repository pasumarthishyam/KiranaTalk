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
}

/** `.env.example` placeholders such as "your-sarvam-key-here" count as "not set". */
const PLACEHOLDER = /^your-.*-here$/i;

function key(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed || PLACEHOLDER.test(trimmed)) return null;
  return trimmed;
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
  };
}
