// Label suggestion for the Shortcut dialog: derive a human-friendly label
// from a URL, offline and dictionary-free. "brand + product" order — the
// hostname's meaningful parts reversed ("console.cloud.google.com" →
// "Google Cloud Console") — so sibling services stay distinguishable.

import { normalizeUrl } from "./url-normalize";

/** Generic leading labels that carry no meaning for a label. */
const GENERIC_PREFIXES = new Set(["www", "m", "mobile"]);

/** Common second-level suffixes ("co.uk", "com.br", …) so the registrable
 * name survives two-level TLDs. Deliberately tiny — a wrong guess only
 * costs one stray word in a label the user can edit. */
const SECOND_LEVEL_SUFFIXES = new Set([
  "ac",
  "co",
  "com",
  "edu",
  "gob",
  "gov",
  "mil",
  "net",
  "org",
]);

/**
 * Suggest a label for a URL (raw dialog input — a scheme is optional).
 * Returns undefined when no sensible suggestion exists; IP addresses come
 * back verbatim. Heuristic, not a brand registry: "youtube.com" becomes
 * "Youtube", not "YouTube" — close enough for a prefill the user can edit.
 */
export function suggestLabel(input: string): string | undefined {
  const normalized = normalizeUrl(input);
  if (!normalized.ok) return undefined;
  const { hostname } = new URL(normalized.url);
  if (!hostname) return undefined;

  // IPv6 ("[::1]") and IPv4 hosts have no words in them.
  if (hostname.includes(":") || /^[\d.]+$/.test(hostname)) return hostname;

  const parts = hostname.split(".").filter(Boolean);

  // Drop the TLD, then a common second-level suffix ("co" of "co.uk").
  if (parts.length >= 2) parts.pop();
  if (parts.length >= 2 && SECOND_LEVEL_SUFFIXES.has(parts.at(-1)!)) {
    parts.pop();
  }

  // Drop generic leading subdomains, but never the last part standing.
  while (parts.length > 1 && GENERIC_PREFIXES.has(parts[0])) parts.shift();

  if (parts.length === 0) return undefined;

  const words = parts
    .reverse()
    .flatMap((part) => part.split("-"))
    .filter(Boolean)
    .map((word) => capitalize(word));
  return words.join(" ");
}

function capitalize(token: string): string {
  // Short tokens are almost always acronyms or stylized names (cnn, aws,
  // g1, x) — length rule, not a dictionary.
  if (token.length <= 3) return token.toUpperCase();
  return token.charAt(0).toUpperCase() + token.slice(1);
}
