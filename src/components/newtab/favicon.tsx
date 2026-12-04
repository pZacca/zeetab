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

type Stage = "remote" | "verified" | "probing" | "local" | "initial";

function useAutoFavicon(
  url: string | undefined,
  localEnabled: boolean
): AutoFavicon {
  // Toggling the local cache restarts the chain, so tiles that settled on
  // the initial get their second chance without a reload.
  const key = `${localEnabled}:${url ?? ""}`;
  const [state, setState] = useState<{
    key?: string;
    stage: Stage;
    objectUrl?: string;
  }>({ stage: "remote" });
  const stage: Stage = state.key === key ? state.stage : "remote";

  const probing = stage === "probing";
  useEffect(() => {
    if (!probing || !url) return;
    let cancelled = false;
    loadLocalFavicon(url).then((result) => {
      if (cancelled) {
        if (result.kind === "hit") URL.revokeObjectURL(result.objectUrl);
        return;
      }
      setState(
        result.kind === "hit"
          ? { key, stage: "local", objectUrl: result.objectUrl }
          : { key, stage: "initial" }
      );
    });
    return () => {
      cancelled = true;
    };
  }, [probing, url, key]);

  // Object URLs live exactly as long as the state that holds them.
  const objectUrl = state.objectUrl;
  useEffect(() => {
    if (!objectUrl) return;
    return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  if (url === undefined) return { stage: "initial" };

  const remoteMiss = () =>
    setState({ key, stage: localEnabled ? "probing" : "initial" });

  if (stage === "remote" || stage === "verified") {
    const src = remoteFaviconUrl(url);
    // Not an http(s) URL: the local cache can't answer either.
    if (!src) return { stage: "initial" };
    return {
      stage: "remote",
      src,
      verified: stage === "verified",
      onLoad: (naturalWidth, naturalHeight) => {
        if (isRemotePlaceholder(naturalWidth, naturalHeight)) remoteMiss();
        else setState({ key, stage: "verified" });
      },
      onMiss: remoteMiss,
    };
  }
  if (stage === "local" && state.objectUrl) {
    return {
      stage: "local",
      objectUrl: state.objectUrl,
      onMiss: () => setState({ key, stage: "initial" }),
    };
  }
  if (stage === "probing") return { stage: "probing" };
  return { stage: "initial" };
}
