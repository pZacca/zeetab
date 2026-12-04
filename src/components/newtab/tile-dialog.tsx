"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Download, LoaderCircle, Upload } from "lucide-react";
import { toast } from "sonner";
import type { IconSource, Shortcut } from "@/lib/newtab/types";
import {
  UPLOAD_MAX_BYTES,
  ALLOWED_UPLOAD_MIME,
} from "@/lib/newtab/types";
import { normalizeUrl } from "@/lib/newtab/url-normalize";
import { suggestLabel } from "@/lib/newtab/suggest-label";
import { siteFaviconUrl } from "@/lib/newtab/favicon";
import { snapshotLocalFavicon } from "@/lib/newtab/favicon-local";
import { cn } from "@/lib/utils";
import { useNewtab } from "./newtab-provider";
import { Favicon } from "./favicon";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

type Props = {
  sectionId: string;
  editingId?: string | undefined;
  onClose: () => void;
};

/** What the icon picker offers. "cache" is saved as an `upload` — a frozen
 * copy of Chrome's cached icon (docs/adr/0004). */
type IconChoice = "auto" | "site" | "cache" | "upload";

/** Availability of a picker option that has to be looked up. */
type Lookup = "unavailable" | "idle" | "loading" | "ready" | "missing";

const PREVIEW_SIZE = 40;

const SITE_HINT: Record<Lookup, string> = {
  unavailable: "needs a url",
  idle: "fetch from site",
  loading: "fetching…",
  ready: "favicon.ico",
  missing: "not found",
};

const CACHE_HINT: Record<Lookup, string> = {
  unavailable: "needs a url",
  idle: "",
  loading: "checking…",
  ready: "cached icon",
  missing: "not cached",
};

function initialChoice(icon: IconSource | undefined): IconChoice {
  if (icon?.kind === "upload") return "upload";
  if (icon?.kind === "site") return "site";
  return "auto";
}

export function TileDialog({ sectionId, editingId, onClose }: Props) {
  const { state, actions, localFavicons } = useNewtab();
  const editing: Shortcut | undefined = editingId
    ? state.config.sections
        .flatMap((s) => s.shortcuts)
        .find((t) => t.id === editingId)
    : undefined;

  const [url, setUrl] = useState(editing?.url ?? "");
  const [label, setLabel] = useState(editing?.label ?? "");
  const [iconMode, setIconMode] = useState<IconChoice>(
    initialChoice(editing?.icon)
  );
  const [uploadDataUrl, setUploadDataUrl] = useState<string | undefined>(
    editing?.icon.kind === "upload" ? editing.icon.dataUrl : undefined
  );
  const [error, setError] = useState<string | undefined>();

  // The URL the icon previews show. Committed on blur, never per
  // keystroke: the automatic preview asks the favicon service and the site
  // preview asks the site, and neither should see half-typed hostnames.
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(
    editing?.url
  );

  // Site icon: a site is contacted only on request — clicking the option
  // for that site, or it being the site an edited Shortcut already uses
  // (every new tab fetches that icon anyway). Having "site" selected
  // doesn't extend to a different site typed in afterwards.
  const [siteRequestedFor, setSiteRequestedFor] = useState<string>();
  const [siteResult, setSiteResult] = useState<{ src: string; ok: boolean }>();
  const siteSrc = previewUrl ? siteFaviconUrl(previewUrl) : undefined;
  const existingSiteSrc =
    editing?.icon.kind === "site" ? siteFaviconUrl(editing.url) : undefined;
  const siteWanted =
    siteSrc !== undefined &&
    (siteRequestedFor === siteSrc || siteSrc === existingSiteSrc);
  let site: Lookup = "ready";
  if (siteSrc === undefined) site = "unavailable";
  else if (!siteWanted) site = "idle";
  else if (siteResult?.src !== siteSrc) site = "loading";
  else if (!siteResult.ok) site = "missing";

  // Chrome cache: local-only lookup, so it runs as soon as there's a URL.
  const cacheOn = localFavicons.supported && localFavicons.enabled;
  const [cacheResult, setCacheResult] = useState<{
    url: string;
    dataUrl: string | undefined;
  }>();
  useEffect(() => {
    if (!cacheOn || !previewUrl) return;
    let cancelled = false;
    snapshotLocalFavicon(previewUrl).then((result) => {
      if (cancelled) return;
      setCacheResult({
        url: previewUrl,
        dataUrl: result.kind === "hit" ? result.dataUrl : undefined,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [cacheOn, previewUrl]);
  let cache: Lookup = "ready";
  if (!previewUrl) cache = "unavailable";
  else if (cacheResult?.url !== previewUrl) cache = "loading";
  else if (!cacheResult.dataUrl) cache = "missing";
  const cacheDataUrl = cache === "ready" ? cacheResult?.dataUrl : undefined;

  function selectIcon(choice: IconChoice) {
    setIconMode(choice);
    setError(undefined);
  }

  function onUrlBlur() {
    const normalized = normalizeUrl(url);
    setPreviewUrl(normalized.ok ? normalized.url : undefined);
    if (!label && url) {
      const suggested = suggestLabel(url);
      if (suggested) setLabel(suggested);
    }
  }

  function handleFile(file: File) {
    if (!(ALLOWED_UPLOAD_MIME as readonly string[]).includes(file.type)) {
      setError("use png, jpeg, webp, or svg");
      return;
    }
    if (file.size > UPLOAD_MAX_BYTES) {
      setError(`file too large (max ${UPLOAD_MAX_BYTES / 1024} KB)`);
      return;
    }
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      if (typeof reader.result === "string") {
        setUploadDataUrl(reader.result);
        setError(undefined);
      }
    });
    reader.addEventListener('error', () => setError("failed to read file"));
    reader.readAsDataURL(file);
  }

  function chosenIcon(pageUrl: string): IconSource | string {
    if (iconMode === "upload") {
      return uploadDataUrl
        ? { kind: "upload", dataUrl: uploadDataUrl }
        : "upload an image or pick another icon";
    }
    if (iconMode === "cache") {
      return cacheDataUrl
        ? { kind: "upload", dataUrl: cacheDataUrl }
        : "chrome has no cached icon for this url";
    }
    if (iconMode === "site") {
      // Keeping a Shortcut's existing site icon isn't a new choice: a
      // failed preview (offline, site down) must not block other edits.
      // New tabs already fall back to the initial when it doesn't load.
      const keepsExisting =
        existingSiteSrc !== undefined &&
        siteFaviconUrl(pageUrl) === existingSiteSrc;
      return site === "missing" && !keepsExisting
        ? "this site has no /favicon.ico — pick another icon"
        : { kind: "site" };
    }
    return { kind: "auto" };
  }

  function submit() {
    const normalized = normalizeUrl(url);
    if (!normalized.ok) {
      setError(normalized.reason);
      return;
    }
    const icon = chosenIcon(normalized.url);
    if (typeof icon === "string") {
      setError(icon);
      return;
    }

    if (editing) {
      actions.updateShortcut(editing.id, {
        url: normalized.url,
        label,
        icon,
      });
    } else {
      actions.addShortcut(sectionId, {
        url: normalized.url,
        label,
        icon,
      });
    }
    toast.success(editing ? "Shortcut updated" : "Shortcut added");
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="border-border/40 bg-secondary text-zinc-100 sm:max-w-md [&>button[data-slot='dialog-close']]:text-zinc-500 [&>button[data-slot='dialog-close']]:opacity-100 [&>button[data-slot='dialog-close']]:hover:text-zinc-100">
        <DialogHeader>
          <DialogTitle className="font-ibm-plex-mono text-base text-zinc-100">
            {editing ? "edit shortcut" : "new shortcut"}
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            url is required; label is guessed from it.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label
              htmlFor="newtab-url"
              className="font-ibm-plex-mono text-[11px] uppercase tracking-wider text-zinc-500"
            >
              url
            </Label>
            <Input
              id="newtab-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onBlur={onUrlBlur}
              placeholder="https://github.com"
              maxLength={2048}
              autoFocus
              className="h-9 border-border/60 bg-zinc-900/50 text-sm focus-visible:border-primary/60 focus-visible:ring-primary/20"
            />
          </div>

          <div className="grid gap-1.5">
            <Label
              htmlFor="newtab-label"
              className="font-ibm-plex-mono text-[11px] uppercase tracking-wider text-zinc-500"
            >
              label
            </Label>
            <Input
              id="newtab-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="optional"
              className="h-9 border-border/60 bg-zinc-900/50 text-sm focus-visible:border-primary/60 focus-visible:ring-primary/20"
            />
          </div>

          <fieldset className="grid gap-2">
            <legend className="mb-1 font-ibm-plex-mono text-[11px] uppercase tracking-wider text-zinc-500">
              icon
            </legend>
            <div
              className={cn(
                "grid gap-2",
                cacheOn ? "grid-cols-4" : "grid-cols-3"
              )}
            >
              <IconOption
                title="automatic"
                hint="default"
                selected={iconMode === "auto"}
                onSelect={() => selectIcon("auto")}
              >
                {previewUrl ? (
                  <Favicon
                    icon={{ kind: "auto" }}
                    url={previewUrl}
                    label={label}
                    size={PREVIEW_SIZE}
                  />
                ) : (
                  <EmptyPreview />
                )}
              </IconOption>

              <IconOption
                title="site"
                hint={SITE_HINT[site]}
                selected={iconMode === "site"}
                disabled={site === "unavailable" || site === "missing"}
                onSelect={() => {
                  if (siteSrc) setSiteRequestedFor(siteSrc);
                  selectIcon("site");
                }}
              >
                {siteWanted && siteSrc && (
                  // Mounted only once requested: this is the request to
                  // the site. Hidden until it proves to be an image.
                  <img
                    key={siteSrc}
                    src={siteSrc}
                    alt=""
                    referrerPolicy="no-referrer"
                    className={cn(
                      "size-10 rounded-md bg-zinc-800 object-cover",
                      site !== "ready" && "hidden"
                    )}
                    onLoad={() => setSiteResult({ src: siteSrc, ok: true })}
                    onError={() => setSiteResult({ src: siteSrc, ok: false })}
                  />
                )}
                {site !== "ready" && (
                  <EmptyPreview>
                    {site === "idle" && <Download className="size-4" />}
                    {site === "loading" && (
                      <LoaderCircle className="size-4 animate-spin" />
                    )}
                  </EmptyPreview>
                )}
              </IconOption>

              {cacheOn && (
                <IconOption
                  title="chrome"
                  hint={CACHE_HINT[cache]}
                  selected={iconMode === "cache"}
                  disabled={cache !== "ready"}
                  onSelect={() => selectIcon("cache")}
                >
                  {cacheDataUrl ? (
                    <img
                      src={cacheDataUrl}
                      alt=""
                      className="size-10 rounded-md bg-zinc-800 object-cover"
                    />
                  ) : (
                    <EmptyPreview>
                      {cache === "loading" && (
                        <LoaderCircle className="size-4 animate-spin" />
                      )}
                    </EmptyPreview>
                  )}
                </IconOption>
              )}

              <IconOption
                title="upload"
                hint="image"
                selected={iconMode === "upload"}
                onSelect={() => selectIcon("upload")}
              >
                {uploadDataUrl ? (
                  <img
                    src={uploadDataUrl}
                    alt=""
                    className="size-10 rounded-md object-cover"
                  />
                ) : (
                  <EmptyPreview>
                    <Upload className="size-4" />
                  </EmptyPreview>
                )}
              </IconOption>
            </div>

            {iconMode === "upload" && (
              <div className="mt-1 flex items-center gap-3 rounded-md border border-border/40 bg-zinc-900/30 p-2">
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Input
                    type="file"
                    accept={ALLOWED_UPLOAD_MIME.join(",")}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFile(f);
                    }}
                    className="h-8 cursor-pointer border-border/60 bg-transparent text-xs file:mr-2 file:cursor-pointer file:rounded file:border-0 file:bg-zinc-800 file:px-2 file:py-1 file:text-zinc-300 hover:file:bg-zinc-700"
                  />
                  <p className="text-[10px] text-zinc-600">
                    png, jpeg, webp, svg · max {UPLOAD_MAX_BYTES / 1024} KB
                  </p>
                </div>
                {uploadDataUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setUploadDataUrl(undefined)}
                    className="shrink-0 text-zinc-400 hover:text-destructive"
                  >
                    remove
                  </Button>
                )}
              </div>
            )}
          </fieldset>

          {error && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
              {error}
            </p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-100"
          >
            cancel
          </Button>
          <Button size="sm" onClick={submit}>
            {editing ? "save" : "add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function IconOption({
  title,
  hint,
  selected,
  disabled = false,
  onSelect,
  children,
}: {
  title: string;
  hint: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "flex min-w-0 flex-col items-center gap-1.5 rounded-md border p-2 text-center transition disabled:pointer-events-none disabled:opacity-50",
        selected
          ? "border-primary/60 bg-primary/10 text-primary"
          : "border-border/60 bg-zinc-900/50 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
      )}
    >
      <span className="grid size-10 place-items-center">{children}</span>
      <span className="text-xs leading-none">{title}</span>
      <span className="w-full truncate text-[10px] leading-none opacity-70">
        {hint || " "}
      </span>
    </button>
  );
}

function EmptyPreview({ children }: { children?: ReactNode }) {
  return (
    <span className="grid size-10 place-items-center rounded-md border border-dashed border-border/60 text-zinc-600">
      {children}
    </span>
  );
}
