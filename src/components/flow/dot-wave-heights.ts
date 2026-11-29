/** The dot-matrix wave is a square of 7 columns by 7 rows of round dots. */
export const DOT_COLS = 7;
export const DOT_ROWS = 7;
/** The middle row, the flat line at rest. */
export const DOT_MID = 3;
/** The middle column; its middle dot is the red core, always lit. */
export const DOT_CENTER = 3;
/** One frame of the wave: about 12 a second, stepped like an LED matrix rather than smoothed. */
export const DOT_FRAME_MS = 83;

/** Every column flat: the wave at rest. */
export const DOT_REST: readonly number[] = Array.from({ length: DOT_COLS }, () => 0);

/** A fixed pseudo-random number in [0, 1) for a column and frame, so the wave is the same each run. */
function noise(column: number, frame: number): number {
  let h = (column * 374761393 + frame * 668265263) ^ 0x5bf03635;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * How many dots each column lights above and below the middle row (0 to 3), `elapsedMs` into a
 * spoken example that lasts `speakMs` and has about `syllables` beats. Loudness rises and falls
 * with the beats, fades in and out at the ends, and its crest moves across the columns (higher
 * towards the middle), so the shape reads as a voice. Outside the spoken time every column is flat.
 */
export function dotWaveHeights(elapsedMs: number, speakMs: number, syllables: number): number[] {
  if (!(elapsedMs >= 0 && elapsedMs < speakMs)) return [...DOT_REST];
  const progress = elapsedMs / speakMs;
  const fade = Math.min(1, progress * 6, (1 - progress) * 6);
  const loudness = fade * (0.35 + 0.65 * Math.abs(Math.sin(progress * Math.PI * syllables)));
  const frame = Math.floor(elapsedMs / DOT_FRAME_MS);
  return Array.from({ length: DOT_COLS }, (_, column) => {
    // A crest travels across the columns, with some noise on top: the peak moves from side to
    // side as in speech, instead of a still "+" in the middle. Edges stay lower.
    const shape = Math.max(0, 1 - Math.abs(column - DOT_CENTER) / 4.6);
    const crest = 0.5 + 0.5 * Math.sin(frame * 0.9 + column * 1.25);
    const height = loudness * shape * 3.8 * (0.25 + 0.45 * crest + 0.3 * noise(column, frame));
    return Math.max(0, Math.min(DOT_MID, Math.round(height)));
  });
}
