"use client";

import { useEffect, useState } from "react";
import type { IconSource } from "@/lib/newtab/types";
import {
  remoteFaviconUrl,
  siteFaviconUrl,
  isRemotePlaceholder,
  hashToColor,
  initialOf,
} from "@/lib/newtab/favicon";
import { loadLocalFavicon } from "@/lib/newtab/favicon-local";
import { hostnameOf } from "@/lib/newtab/url-normalize";
import { cn } from "@/lib/utils";
import { useNewtab } from "./newtab-provider";

type Props = {
  icon: IconSource;
  url: string;
  label: string;
  size?: number;
};

// Resolution order for `auto` icons (see docs/adr/0003):
//   1. The remote favicon service — sharpest icons, but it doesn't know
//      every host (intranet, localhost, small or login-only sites).
//   2. Chrome's local favicon cache, only when the remote service had no
//      icon and the user opted in — fills the gaps with whatever icon
//      Chrome saw while browsing (often small, but real).
//   3. The colored-initial tile.
export function Favicon({ icon, url, label, size = 64 }: Props) {
  const { localFavicons } = useNewtab();
  const auto = useAutoFavicon(
    icon.kind === "auto" ? url : undefined,
    localFavicons.enabled
  );

  if (icon.kind === "upload") {
    return (
      <img
        src={icon.dataUrl}
        alt=""
        width={size}
        height={size}
        className="rounded-lg object-cover"
        style={{ width: size, height: size }}
        draggable={false}
      />
    );
  }

  if (icon.kind === "site") {
    return <SiteFavicon url={url} label={label} size={size} />;
  }

  if (auto.stage === "remote") {
    // Hidden until onLoad has ruled out the service's placeholder globe,
    // so unknown hosts don't flash it before falling through.
    return (
      <div
        className="overflow-hidden rounded-lg bg-zinc-800"
        style={{ width: size, height: size }}
      >
        <img
          // A new element per src guarantees a fresh load event.
          key={auto.src}
          src={auto.src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          referrerPolicy="no-referrer"
          className={cn(
            "size-full object-cover",
            auto.verified ? "opacity-100" : "opacity-0"
          )}
          draggable={false}
          onLoad={(e) => {
            const { naturalWidth, naturalHeight } = e.currentTarget;
            auto.onLoad(naturalWidth, naturalHeight);
          }}
          onError={auto.onMiss}
        />
      </div>
    );
  }

  if (auto.stage === "probing") {
    return (
      <div
        aria-hidden
        className="rounded-lg bg-zinc-800"
        style={{ width: size, height: size }}
      />
    );
  }

  if (auto.stage === "local") {
    return (
      <img
        src={auto.objectUrl}
        alt=""
        width={size}
        height={size}
        className="rounded-lg bg-zinc-800 object-cover"
        style={{ width: size, height: size }}
        draggable={false}
        onError={auto.onMiss}
      />
    );
  }

  return <InitialTile url={url} label={label} size={size} />;
}

type TileProps = { url: string; label: string; size: number };

// The user picked the site's own /favicon.ico (docs/adr/0004). No
// placeholder check: a tiny icon is still the site's real one, and the
// user saw it in the dialog before choosing it. Unreachable, or not an
// image (an SPA answering every path with HTML) → the initial.
function SiteFavicon({ url, label, size }: TileProps) {
  const [erroredUrl, setErroredUrl] = useState<string | undefined>();
  const src = siteFaviconUrl(url);
  if (!src || erroredUrl === url) {
    return <InitialTile url={url} label={label} size={size} />;
  }
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      className="rounded-lg bg-zinc-800 object-cover"
      style={{ width: size, height: size }}
      draggable={false}
      onError={() => setErroredUrl(url)}
    />
  );
}

function InitialTile({ url, label, size }: TileProps) {
  const host = hostnameOf(url);
  return (
    <div
      aria-hidden
      className="flex items-center justify-center rounded-lg font-ibm-plex-mono text-xl font-semibold text-white"
      style={{
        width: size,
        height: size,
        backgroundColor: hashToColor(host || label),
      }}
    >
      {initialOf(label, host)}
    </div>
  );
}

type AutoFavicon =
  | {
      stage: "remote";
      src: string;
      /** onLoad confirmed a real icon (not the placeholder). */
      verified: boolean;
      onLoad: (naturalWidth: number, naturalHeight: number) => void;
      onMiss: () => void;
    }
  /** Remote missed; asking Chrome's local cache. */
  | { stage: "probing" }
  | { stage: "local"; objectUrl: string; onMiss: () => void }
  | { stage: "initial" };

function useAutoFavicon(
  url: string | undefined,
  localEnabled: boolean
): AutoFavicon {
  const src = url === undefined ? undefined : remoteFaviconUrl(url);

  // Remote outcome, keyed by the remote URL itself. Independent of the
  // local toggle on purpose: resetting it would hide an <img> that has
  // already loaded and will never fire onLoad again (same element, same
  // src). Keying by src (not page URL) covers page URLs that share an
  // origin — same src, no new load event to wait for.
  const [remote, setRemote] = useState<{ src: string; ok: boolean }>();
  let remoteState: "pending" | "ok" | "miss" = "miss";
  if (src && remote?.src !== src) remoteState = "pending";
  else if (src && remote?.ok) remoteState = "ok";

  // Local fallback: only after a remote miss, only when opted in. Turning
  // the toggle on re-probes, so tiles that settled on the initial get a
  // second chance without a reload.
  const wantLocal = remoteState === "miss" && localEnabled && !!url;
  const [local, setLocal] = useState<{
    url: string;
    objectUrl: string | undefined;
  }>();
  useEffect(() => {
    if (!wantLocal || !url) return;
    let cancelled = false;
    loadLocalFavicon(url).then((result) => {
      if (cancelled) {
        if (result.kind === "hit") URL.revokeObjectURL(result.objectUrl);
        return;
      }
      setLocal({
        url,
        objectUrl: result.kind === "hit" ? result.objectUrl : undefined,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [wantLocal, url]);

  // Object URLs live exactly as long as the state that holds them.
  const objectUrl = local?.objectUrl;
  useEffect(() => {
    if (!objectUrl) return;
    return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  if (url === undefined) return { stage: "initial" };
  if (src && remoteState !== "miss") {
    return {
      stage: "remote",
      src,
      verified: remoteState === "ok",
      onLoad: (naturalWidth, naturalHeight) =>
        setRemote({
          src,
          ok: !isRemotePlaceholder(naturalWidth, naturalHeight),
        }),
      onMiss: () => setRemote({ src, ok: false }),
    };
  }
  if (!localEnabled) return { stage: "initial" };
  if (local?.url !== url) return { stage: "probing" };
  if (local.objectUrl) {
    return {
      stage: "local",
      objectUrl: local.objectUrl,
      onMiss: () => setLocal({ url, objectUrl: undefined }),
    };
  }
  return { stage: "initial" };
}
