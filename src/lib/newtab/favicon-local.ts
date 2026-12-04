// Adapter for Chrome's local favicon cache endpoint
// (`chrome-extension://<id>/_favicon/`, MV3 + the optional "favicon"
// permission). This is the only favicon source that never touches the
// network. Firefox has no extension-accessible equivalent (Bugzilla
// 1315616) and the web demo has no `chrome.runtime`, so every guard here
// fails closed and callers fall back to the colored-initial tile.
//
// Not unit-tested: everything in this file talks to browser APIs. The pure
// URL construction it relies on lives in favicon.ts.

import {
  LOCAL_FAVICON_SIZE,
  localFaviconCandidates,
  localFaviconUrl,
} from "./favicon";
import { UPLOAD_MAX_BYTES } from "./types";

const FAVICON_PERMISSION = "favicon";

type PermissionsApi = {
  contains: (p: { permissions: string[] }) => Promise<boolean>;
  request: (p: { permissions: string[] }) => Promise<boolean>;
  remove: (p: { permissions: string[] }) => Promise<boolean>;
};

type PermissionsChange = { permissions?: string[] };

type PermissionsEvent = {
  addListener: (listener: (change: PermissionsChange) => void) => void;
  removeListener: (listener: (change: PermissionsChange) => void) => void;
};

type ChromeLike = {
  runtime?: { getURL?: (path: string) => string };
  permissions?: Partial<
    PermissionsApi & { onAdded: PermissionsEvent; onRemoved: PermissionsEvent }
  >;
};

function chromeGlobal(): ChromeLike | undefined {
  return (globalThis as { chrome?: ChromeLike }).chrome;
}

/**
 * True only on a page that can possibly use `_favicon/`: an actual
 * `chrome-extension:` document with the full permissions API. Ordinary web
 * pages can expose a partial `window.chrome`, and Firefox pages are
 * `moz-extension:` — both fail here.
 */
export function supportsLocalFavicons(): boolean {
  if (globalThis.location?.protocol !== "chrome-extension:") return false;
  const c = chromeGlobal();
  return (
    typeof c?.runtime?.getURL === "function" &&
    typeof c?.permissions?.contains === "function" &&
    typeof c?.permissions?.request === "function" &&
    typeof c?.permissions?.remove === "function"
  );
}

export async function hasLocalFaviconPermission(): Promise<boolean> {
  try {
    if (!supportsLocalFavicons()) return false;
    return (
      (await chromeGlobal()?.permissions?.contains?.({
        permissions: [FAVICON_PERMISSION],
      })) === true
    );
  } catch {
    return false;
  }
}

/** Must be called from a user-gesture handler (Chrome requirement). */
export async function requestLocalFaviconPermission(): Promise<boolean> {
  try {
    if (!supportsLocalFavicons()) return false;
    return (
      (await chromeGlobal()?.permissions?.request?.({
        permissions: [FAVICON_PERMISSION],
      })) === true
    );
  } catch {
    return false;
  }
}

export async function removeLocalFaviconPermission(): Promise<boolean> {
  try {
    return (
      (await chromeGlobal()?.permissions?.remove?.({
        permissions: [FAVICON_PERMISSION],
      })) === true
    );
  } catch {
    return false;
  }
}

/**
 * Calls `listener` with the new grant state whenever the "favicon"
 * permission is granted or removed from outside this page — another tab's
 * settings toggle, for one. Returns the unsubscribe function.
 */
export function onLocalFaviconPermissionChange(
  listener: (granted: boolean) => void
): () => void {
  const permissions = supportsLocalFavicons()
    ? chromeGlobal()?.permissions
    : undefined;
  const { onAdded, onRemoved } = permissions ?? {};
  if (!onAdded || !onRemoved) return () => {};

  const added = (change: PermissionsChange) => {
    if (change.permissions?.includes(FAVICON_PERMISSION)) listener(true);
  };
  const removed = (change: PermissionsChange) => {
    if (change.permissions?.includes(FAVICON_PERMISSION)) listener(false);
  };
  onAdded.addListener(added);
  onRemoved.addListener(removed);
  return () => {
    onAdded.removeListener(added);
    onRemoved.removeListener(removed);
  };
}

export type LocalFaviconResult =
  /** Cached icon found — caller owns (and must revoke) the object URL. */
  | { kind: "hit"; objectUrl: string }
  /** Never-visited site: Chrome served its default globe placeholder. */
  | { kind: "miss" }
  /** Endpoint unusable (no permission, fetch blocked, bad URL). */
  | { kind: "error" };

/**
 * Probe Chrome's favicon cache for a page. `_favicon/` never 404s — for
 * unknown pages it returns a bundled globe placeholder — so a "miss" is
 * detected by byte-comparing against a sentinel response for a host that
 * cannot exist (reserved `.invalid` TLD). The globe asset varies by size and
 * browser theme, so the sentinel is fetched per (size, color-scheme) and
 * kept in memory only: Chrome may learn a real icon the moment the user
 * visits the site, and nothing here should remember otherwise.
 */
export async function loadLocalFavicon(
  pageUrl: string,
  size: number = LOCAL_FAVICON_SIZE
): Promise<LocalFaviconResult> {
  const result = await probeLocalFavicon(pageUrl, size);
  if (result.kind !== "hit") return result;
  return { kind: "hit", objectUrl: URL.createObjectURL(result.blob) };
}

export type LocalFaviconSnapshot =
  | { kind: "hit"; dataUrl: string }
  | { kind: "miss" }
  /** Endpoint unusable, or the icon breaks the upload limits. */
  | { kind: "error" };

const PNG_SIGNATURE = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

/**
 * The cached icon as a data URL, to be stored as an `upload` Icon Source
 * (docs/adr/0004): a frozen copy that needs no permission or network to
 * render, and survives Export into Firefox or the Demo. Held to the upload
 * size limit.
 *
 * `_favicon` responses carry no Content-Type — the blob's type is "" — so
 * the type can't be checked the way an upload's is. The endpoint encodes
 * PNG; the bytes' signature is checked instead of trusting that, and the
 * data URL is labeled `image/png` here.
 */
export async function snapshotLocalFavicon(
  pageUrl: string,
  size: number = LOCAL_FAVICON_SIZE
): Promise<LocalFaviconSnapshot> {
  const result = await probeLocalFavicon(pageUrl, size);
  if (result.kind !== "hit") return result;
  const { bytes } = result;
  if (
    bytes.length > UPLOAD_MAX_BYTES ||
    !PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)
  )
    return { kind: "error" };
  try {
    const png = new Blob([bytes], { type: "image/png" });
    return { kind: "hit", dataUrl: await blobToDataUrl(png) };
  } catch {
    return { kind: "error" };
  }
}

type ProbeResult =
  | { kind: "hit"; blob: Blob; bytes: Uint8Array<ArrayBuffer> }
  | { kind: "miss" }
  | { kind: "error" };

/** First hit across localFaviconCandidates (cache matches are exact-URL
 * only). A miss if any candidate cleanly missed; an error only if the
 * endpoint failed for all of them. */
async function probeLocalFavicon(
  pageUrl: string,
  size: number
): Promise<ProbeResult> {
  let missed = false;
  for (const candidate of localFaviconCandidates(pageUrl)) {
    const result = await probeOne(candidate, size);
    if (result.kind === "hit") return result;
    if (result.kind === "miss") missed = true;
  }
  return missed ? { kind: "miss" } : { kind: "error" };
}

async function probeOne(pageUrl: string, size: number): Promise<ProbeResult> {
  try {
    const base = chromeGlobal()?.runtime?.getURL?.("/_favicon/");
    if (!base) return { kind: "error" };
    const url = localFaviconUrl(pageUrl, base, size);
    if (!url) return { kind: "error" };

    // Chrome's globe follows the color scheme, so the candidate and the
    // sentinel must both be fetched under the one read here.
    const dark = prefersDarkScheme();
    const response = await fetch(url);
    if (!response.ok) return { kind: "error" };
    const blob = await response.blob();
    const bytes = new Uint8Array(await blob.arrayBuffer());

    // Without a placeholder to compare against — none fetched, or the scheme
    // changed meanwhile — a real icon can't be told from Chrome's globe, and
    // a snapshot would store that globe for good.
    const sentinel = await sentinelBytes(base, size, dark);
    if (!sentinel || prefersDarkScheme() !== dark) return { kind: "error" };
    if (bytesEqual(bytes, sentinel)) return { kind: "miss" };
    return { kind: "hit", blob, bytes };
  } catch {
    return { kind: "error" };
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("unexpected FileReader result"));
    });
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(blob);
  });
}

function prefersDarkScheme(): boolean {
  return (
    globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false
  );
}

const sentinelCache = new Map<string, Promise<Uint8Array | undefined>>();

function sentinelBytes(
  base: string,
  size: number,
  dark: boolean
): Promise<Uint8Array | undefined> {
  const key = `${size}:${dark ? "dark" : "light"}`;
  let pending = sentinelCache.get(key);
  if (!pending) {
    pending = fetchSentinel(base, size).then((bytes) => {
      // Don't cache a failed probe, or one the scheme changed under (its
      // bytes may be the other scheme's globe) — retry on the next tile.
      if (!bytes || prefersDarkScheme() !== dark) sentinelCache.delete(key);
      return bytes;
    });
    sentinelCache.set(key, pending);
  }
  return pending;
}

async function fetchSentinel(
  base: string,
  size: number
): Promise<Uint8Array | undefined> {
  try {
    const unknowable = `https://zeetab-${Math.random().toString(36).slice(2)}.invalid/`;
    const url = localFaviconUrl(unknowable, base, size);
    if (!url) return undefined;
    const response = await fetch(url);
    if (!response.ok) return undefined;
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    return undefined;
  }
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}
