/**
 * What a page says to a reader that does not run JavaScript: a crawler, a link-preview bot, or an
 * AI agent fetching the live link. Used by `npm run check:live` and by the tests that keep every
 * screen readable that way.
 *
 * The risk it guards against: a streamed page sends a placeholder first and the real content
 * afterwards inside `<div hidden id="S:0">`, to be swapped in by a script. A reader with no
 * script engine that honours `hidden` then sees only the placeholder.
 */

export interface PageText {
  /** `<title>` text when the tag is inside `<head>`, else null. */
  title: string | null;
  /** The meta description when it is inside `<head>`, else null. */
  description: string | null;
  /** Streamed segments waiting for a script to place them (`<div hidden id="S:…">`). */
  hiddenSegments: number;
  /** JSON-LD blocks, parsed. A block that is not valid JSON is left out. */
  structuredData: unknown[];
  /** Text of `<body>` outside any element carrying the `hidden` attribute, one entry per text run. */
  text: string[];
  /** Number of words in `text`. */
  words: number;
  /** `href` of every link outside hidden elements. */
  links: string[];
}

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

/** Elements whose content is never text for a reader. */
const SKIPPED_TAGS = new Set(["script", "style", "template", "svg"]);

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X"))
      return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
    if (code.startsWith("#")) return String.fromCodePoint(Number.parseInt(code.slice(1), 10));
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

function attribute(attributes: string, name: string): string | null {
  const match = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(attributes);
  return match ? decode(match[2] ?? match[3] ?? "") : null;
}

/** True for the `hidden` attribute itself, not for the word inside a value (`class="flex hidden"`). */
function hasHidden(attributes: string): boolean {
  const names = attributes.replace(/"[^"]*"|'[^']*'/g, '""');
  return /(^|\s)hidden(\s|=|\/|$)/i.test(names);
}

/** Reads the parts of an HTML document a no-JavaScript reader can use. */
export function readPage(html: string): PageText {
  const headEnd = html.search(/<\/head>/i);
  // Comments are dropped first: a title inside one is not a title.
  const head = (headEnd < 0 ? "" : html.slice(0, headEnd)).replace(/<!--[\s\S]*?-->/g, "");
  const titleMatch = /<title[^>]*>([^<]*)<\/title>/i.exec(head);
  const descriptionTag = /<meta\b[^>]*\sname\s*=\s*["']description["'][^>]*>/i.exec(head)?.[0] ?? "";

  const structuredData: unknown[] = [];
  for (const match of html.matchAll(
    /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      structuredData.push(JSON.parse(match[1] ?? ""));
    } catch {
      // Not valid JSON: it would be no use to a reader either.
    }
  }

  const bodyStart = html.search(/<body\b/i);
  const body = bodyStart < 0 ? html : html.slice(bodyStart);
  const text: string[] = [];
  const links: string[] = [];
  /** Open elements, each marked when it (or an ancestor) hides its content. */
  const stack: { tag: string; hidden: boolean }[] = [];
  const hiddenNow = () => stack.length > 0 && stack[stack.length - 1]!.hidden;

  const tagPattern = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let cursor = 0;
  for (let match = tagPattern.exec(body); match; match = tagPattern.exec(body)) {
    if (!hiddenNow()) {
      const run = decode(body.slice(cursor, match.index)).replace(/\s+/g, " ").trim();
      if (run) text.push(run);
    }
    cursor = tagPattern.lastIndex;
    const tag = match[2]?.toLowerCase();
    if (!tag) continue; // a comment
    const attributes = match[3] ?? "";
    if (match[1]) {
      // Close the nearest open element of this name; tolerate unclosed inline tags above it.
      const index = stack.map((entry) => entry.tag).lastIndexOf(tag);
      if (index >= 0) stack.length = index;
      continue;
    }
    const hidden = hiddenNow() || hasHidden(attributes) || SKIPPED_TAGS.has(tag);
    if (tag === "a" && !hidden) {
      const href = attribute(attributes, "href");
      if (href) links.push(href);
    }
    if (VOID_TAGS.has(tag) || attributes.trimEnd().endsWith("/")) continue;
    if (SKIPPED_TAGS.has(tag)) {
      // Raw text: jump to the closing tag so `<` inside a script is not read as markup.
      const close = body.toLowerCase().indexOf(`</${tag}`, cursor);
      const end = close < 0 ? body.length : body.indexOf(">", close) + 1;
      cursor = end;
      tagPattern.lastIndex = end;
      continue;
    }
    stack.push({ tag, hidden });
  }

  return {
    title: titleMatch?.[1] ? decode(titleMatch[1]).trim() : null,
    description: attribute(descriptionTag, "content"),
    hiddenSegments: (
      html.match(/<div\b[^>]*\shidden[^>]*\sid="S:\d+"|<div\b[^>]*\sid="S:\d+"[^>]*\shidden/g) ?? []
    ).length,
    structuredData,
    text,
    words: text.join(" ").split(/\s+/).filter(Boolean).length,
    links,
  };
}
