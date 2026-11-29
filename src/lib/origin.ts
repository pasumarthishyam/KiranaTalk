/**
 * The public address of this app, for absolute links (page metadata, `robots.txt`, the sitemap,
 * `llms.txt`). A configured address wins; otherwise it is read from the request, so a fresh deploy
 * gives correct links with nothing set.
 *
 * Only `Host` names the site. `X-Forwarded-Host` is not read: a client can send any value in it,
 * and a proxy that appends to the header leaves the client's value first. `Host` is what the
 * hosting platform routed the request on. A proxy that rewrites `Host` needs `PUBLIC_BASE_URL`.
 */

/** The request headers that are read: `host`, and the scheme a reverse proxy reports. */
export interface OriginHeaders {
  get(name: string): string | null;
}

/** Hosts reached without TLS: loopback, the private IPv4 ranges, and `*.localhost`. */
const LOCAL_HOST =
  /^(localhost|[a-z0-9-]+\.localhost|0\.0\.0\.0|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i;

/** A host header is `name[:port]` only. Anything else (a path, a space, a scheme) is refused. */
const SAFE_HOST = /^[a-z0-9.-]+(:\d{1,5})?$|^\[[0-9a-f:]+\](:\d{1,5})?$/i;

const FALLBACK = "http://localhost:3000";

/** The first value of a comma-separated proxy header ("https, http" -> "https"). */
function first(value: string | null): string | null {
  const head = value?.split(",")[0]?.trim();
  return head ? head : null;
}

/**
 * `configured` (from `PUBLIC_BASE_URL`) when set; else the `host` header, with the scheme the
 * proxy forwards, or https unless the host is a local address. Never throws: a missing or odd
 * header falls back to localhost.
 */
export function originFrom(headers: OriginHeaders, configured: string | null): string {
  if (configured) return configured;
  const host = first(headers.get("host"));
  if (!host || !SAFE_HOST.test(host)) return FALLBACK;
  const forwarded = first(headers.get("x-forwarded-proto"));
  const scheme =
    forwarded === "http" || forwarded === "https" ? forwarded : LOCAL_HOST.test(host) ? "http" : "https";
  try {
    // The URL parser has the last word: "example.com:99999" passes the pattern above and is no address.
    return new URL(`${scheme}://${host}`).origin;
  } catch {
    return FALLBACK;
  }
}
