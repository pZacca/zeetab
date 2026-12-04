// Favicon URL builders — pure, environment-free. The runtime choice between
// the local source (Chrome's favicon cache, favicon-local.ts) and the remote
// service happens in the Favicon component; see docs/adr/0003.

/** Raster size requested from the remote service. Tiles render at up to 64
 * CSS px, so 128 keeps them sharp on 2× displays. */
export const FAVICON_SIZE = 128;

/** Raster size requested from Chrome's local cache. Chrome stores favicons
 * at 16 and 32 px only (16 dip at 1×/2×), even when the site offers more;
 * asking `_favicon` for a larger `size` returns a nearest-neighbour upscale
 * of the 32 px bitmap — visibly blocky (measured in Chromium). Asking for
 * 32 gets the stored bitmap and leaves the upscale to the browser's smooth
 * scaling, as with the remote service's 32 px icons. */
export const LOCAL_FAVICON_SIZE = 32;

/**
 * Remote favicon lookup via Google's faviconV2 endpoint. Unlike DuckDuckGo's
 * ip3 (used before), it returns distinct per-subdomain icons
 * (calendar.google.com ≠ mail.google.com) at up to 128×128.
 *
 * Only the Shortcut's scheme + hostname are sent — never path or query.
 * Unknown hosts don't trigger `<img onError>`: see isRemotePlaceholder.
 */
export function remoteFaviconUrl(url: string): string | undefined {
  const origin = httpOriginOf(url);
  if (!origin) return undefined;
  const service = new URL("https://t3.gstatic.com/faviconV2");
  service.searchParams.set("client", "SOCIAL");
  service.searchParams.set("type", "FAVICON");
  service.searchParams.set("fallback_opts", "TYPE,SIZE,URL");
  service.searchParams.set("url", origin);
  service.searchParams.set("size", String(FAVICON_SIZE));
  return service.toString();
}

/**
 * The site's own `/favicon.ico` — the "site" Icon Source, picked per
 * Shortcut by the user (docs/adr/0004). The request goes to the Shortcut's
 * own origin, never a third party; the port is kept because local dev
 * servers are a prime use case. Only the conventional path is tried:
 * finding `<link rel="icon">` would mean reading the page's HTML, which
 * needs host permissions for every site.
 */
export function siteFaviconUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return undefined;
    if (!parsed.hostname) return undefined;
    return `${parsed.origin}/favicon.ico`;
  } catch {
    return undefined;
  }
}

/** Largest edge, in px, of the remote service's "no icon" placeholder. */
export const REMOTE_PLACEHOLDER_MAX_PX = 16;

/**
 * Whether a loaded remote favicon is the service's placeholder rather than
 * a real icon. For unknown hosts gstatic answers HTTP 404 *with* a 16×16
 * globe PNG body, and browsers render it — `onError` never fires. The
 * status is invisible to page script too (cross-origin without CORS;
 * Resource Timing reports 0), so the image's size is the only signal: real
 * icons arrive at 18/32/128…, the globe at 16. A genuine 16 px icon is
 * misread as a miss — acceptable, it would be a 4× upscale on a 64 px tile.
 * 0×0 (nothing decoded) also counts as a miss.
 */
export function isRemotePlaceholder(
  naturalWidth: number,
  naturalHeight: number
): boolean {
  return (
    naturalWidth <= REMOTE_PLACEHOLDER_MAX_PX &&
    naturalHeight <= REMOTE_PLACEHOLDER_MAX_PX
  );
}

/**
 * URL into Chrome's local favicon cache. `base` is
 * `chrome.runtime.getURL("/_favicon/")`. The full page URL is passed
 * (unlike the remote builder) — it never leaves the browser, and Chrome
 * only matches the exact page URL that was visited: another path on the
 * same host, or the other scheme, is a miss (no fallback to the host).
 */
export function localFaviconUrl(
  pageUrl: string,
  base: string,
  size: number = LOCAL_FAVICON_SIZE
): string | undefined {
  if (!httpOriginOf(pageUrl)) return undefined;
  try {
    const endpoint = new URL(base);
    endpoint.searchParams.set("pageUrl", pageUrl);
    endpoint.searchParams.set("size", String(size));
    return endpoint.toString();
  } catch {
    return undefined;
  }
}

/**
 * Page URLs to try, in order, against Chrome's local favicon cache. The
 * cache only matches the exact page URL that was visited, and a Shortcut
 * often isn't the exact page the user lands on — so after the URL itself
 * (and without its #fragment) come the site's root, the root under the
 * other scheme, and the root with/without "www." — the usual redirects.
 * Every candidate is a local lookup; nothing here touches the network.
 *
 * The scheme isn't flipped when the URL has an explicit port (http and
 * https don't share one), and "www." is only added to two-label hosts
 * ("example.com", not "calendar.google.com", IPs, or "localhost").
 */
export function localFaviconCandidates(pageUrl: string): string[] {
  let parsed: URL;
  try {
    parsed = new URL(pageUrl);
  } catch {
    return [];
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return [];
  if (!parsed.hostname) return [];

  const candidates: string[] = [];
  const add = (candidate: string) => {
    if (!candidates.includes(candidate)) candidates.push(candidate);
  };
  add(parsed.href);
  if (parsed.hash) {
    const withoutHash = new URL(parsed.href);
    withoutHash.hash = "";
    add(withoutHash.href);
  }

  const port = parsed.port ? `:${parsed.port}` : "";
  const otherScheme = parsed.protocol === "https:" ? "http:" : "https:";
  const schemes = port ? [parsed.protocol] : [parsed.protocol, otherScheme];
  const twin = wwwTwin(parsed.hostname);
  const hosts = twin ? [parsed.hostname, twin] : [parsed.hostname];
  for (const host of hosts) {
    for (const scheme of schemes) add(`${scheme}//${host}${port}/`);
  }
  return candidates;
}

function wwwTwin(hostname: string): string | undefined {
  if (hostname.startsWith("www.")) return hostname.slice(4);
  const labels = hostname.split(".");
  if (labels.length !== 2 || labels.every((label) => /^\d+$/.test(label)))
    return undefined;
  return `www.${hostname}`;
}

/** scheme + hostname of an http(s) URL, or undefined. Imported Configs are
 * only structurally validated, so URL strings here can be arbitrary. */
function httpOriginOf(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return undefined;
    if (!parsed.hostname) return undefined;
    return `${parsed.protocol}//${parsed.hostname}`;
  } catch {
    return undefined;
  }
}

export function hashToColor(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = Math.trunc(hash * 31 + (input.codePointAt(i) ?? 0));
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 55%, 42%)`;
}

export function initialOf(label: string, hostname = ""): string {
  const src = (label || hostname).trim();
  if (!src) return "?";
  return src.charAt(0).toUpperCase();
}
