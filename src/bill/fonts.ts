/**
 * Font families for the bill canvas. `families` is `canvasFontFamilies` from `src/app/fonts.ts`
 * (the generated `next/font/local` names); the shape is repeated here so this file stays free of
 * Next.js imports and can run beside a server canvas later.
 */
export interface BillFontFamilies {
  latin: string;
  latinExt: string;
  telugu: string;
  devanagari: string;
}

/** Telugu and Devanagari conjuncts, the rupee sign and every digit: loads each face that matters. */
export const FONT_SAMPLE = "కంది పప్పు లక్ష్మి स्त्री चीनी ₹ 0123456789";

const LOAD_TIMEOUT_MS = 8000;

function splitFamilies(list: string): string[] {
  return list
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

/**
 * One CSS font-family list: Inter first (so digits are Inter), then Inter's Latin Extended file
 * (rupee sign), Noto Sans Telugu, Noto Sans Devanagari, then the generated metric fallbacks and
 * `sans-serif`. Each `next/font` family string is "'Primary', 'Primary Fallback'"; the fallbacks
 * go after every primary so a fallback face (Arial) never wins a glyph a bundled face has.
 */
export function billFontStack(families: BillFontFamilies): string {
  const ordered = [families.latin, families.latinExt, families.telugu, families.devanagari].map(
    splitFamilies,
  );
  const primaries = ordered.map((names) => names[0]).filter((name): name is string => Boolean(name));
  const fallbacks = ordered.flatMap((names) => names.slice(1));
  const seen = new Set<string>();
  const stack: string[] = [];
  for (const name of [...primaries, ...fallbacks, "sans-serif"]) {
    const key = name.replace(/["']/g, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    stack.push(name);
  }
  return stack.join(", ");
}

/**
 * Browser only. Waits for the regular and bold faces of every family before drawing, because a
 * canvas draws with whatever is loaded at that instant and never repaints. Never rejects: if a
 * face fails or is slow, drawing proceeds with the fallback rather than blocking the bill.
 */
export async function loadBillFonts(families: BillFontFamilies): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  const loads: Promise<unknown>[] = [];
  for (const family of [families.latin, families.latinExt, families.telugu, families.devanagari]) {
    for (const weight of [400, 700]) {
      loads.push(document.fonts.load(`${weight} 38px ${family}`, FONT_SAMPLE).catch(() => []));
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, LOAD_TIMEOUT_MS);
  });
  await Promise.race([Promise.all(loads).then(() => document.fonts.ready), timeout]);
  clearTimeout(timer);
}
