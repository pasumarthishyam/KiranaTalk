import localFont from "next/font/local";

/**
 * All fonts are bundled woff2 files (SIL Open Font License), so the build never calls a font CDN.
 * Inter covers Latin text and every digit; the Noto faces cover Telugu and Devanagari.
 * The browser picks a face per glyph by walking the stack in `--font-sans`. The generated metric
 * fallbacks are switched off so no system font can sit between two of these faces in that stack
 * (otherwise the rupee sign would come from Arial instead of Inter).
 */
export const inter = localFont({
  src: "./fonts/Inter-latin.woff2",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-inter",
});

/** Latin Extended holds the rupee sign (U+20B9). */
export const interExt = localFont({
  src: "./fonts/Inter-latin-ext.woff2",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-inter-ext",
});

export const telugu = localFont({
  src: "./fonts/NotoSansTelugu.woff2",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-telugu",
});

export const devanagari = localFont({
  src: "./fonts/NotoSansDevanagari.woff2",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-deva",
  preload: false,
});

export const fontVariables = [inter.variable, interExt.variable, telugu.variable, devanagari.variable].join(
  " ",
);

/** Generated family names, needed when drawing the bill on a canvas (`ctx.font`). */
export const canvasFontFamilies = {
  latin: inter.style.fontFamily,
  latinExt: interExt.style.fontFamily,
  telugu: telugu.style.fontFamily,
  devanagari: devanagari.style.fontFamily,
};
