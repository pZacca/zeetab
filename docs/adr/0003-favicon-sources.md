# 0003 — Favicon sources: gstatic remote + opt-in Chrome local cache

Date: 2026-08-31
Status: accepted

## Context

Auto icons were fetched from DuckDuckGo (`icons.duckduckgo.com/ip3/`),
which returns the identical generic "G" icon — 32×32 at best — for most
Google subdomains (calendar, mail, console.cloud, console.firebase, …).
Rendered on a 64 px tile, every Google product shortcut looked like the
same blurry logo.

Chrome (MV3) exposes the browser's own favicon cache to extensions via
`chrome-extension://<id>/_favicon/?pageUrl=…&size=…`, gated behind the
`"favicon"` permission — a zero-network source, but Chrome-only (Firefox
has no equivalent: Bugzilla 1315616) and only populated for pages the
profile has visited. Lookups match the exact visited page URL — another
path on the same host, or http vs https, is a miss; there is no fallback
to the host (verified in Chromium). Responses carry no Content-Type.
Chrome stores favicons at 16 and 32 px only, even when a site offers
larger ones; a larger `size` request returns a nearest-neighbour (blocky)
upscale, so lookups ask for 32 and let the browser scale smoothly. A site
whose own favicon is 16 px (Google Classroom, for one) stays low-res from
this source.

## Decision

Two sources, tried in order by the `Favicon` component, then the
colored-initial tile:

1. **Remote (default, all three artifacts):** Google's faviconV2 endpoint
   (`t3.gstatic.com/faviconV2`), which serves distinct per-subdomain icons
   at up to 128×128. Only scheme + hostname are sent, with
   `referrerPolicy="no-referrer"`. It is an undocumented endpoint (though
   Chromium itself uses it); treated as replaceable best-effort
   infrastructure. Unknown hosts get HTTP 404 *with a 16×16 globe PNG
   body*, which browsers render — `<img onError>` never fires (verified in
   Chrome 143). The status is hidden from page script (cross-origin, no
   CORS headers; Resource Timing `responseStatus` reports 0), so a miss is
   detected by size: a result of ≤16 px on both edges counts as the
   placeholder (`isRemotePlaceholder`). Real icons come back at 18/32/128…;
   a genuine 16 px icon is misread as a miss, which is acceptable — it
   would render as a 4× upscale on a 64 px tile. The image stays hidden
   until that check passes, so the globe never flashes.
2. **Local (Chrome, opt-in), only for remote misses:** the `_favicon`
   cache, behind an **optional** `"favicon"` permission toggled in
   settings. Optional on purpose: a required permission adds the "Read the
   icons of the websites you visit" warning on update and can disable the
   extension for existing users until accepted. `_favicon` never 404s —
   unknown pages get a globe placeholder — so a cache miss is detected by
   byte-comparing against a sentinel response for a random `.invalid` host
   (the globe varies by size and theme; nothing is persisted). Because
   matches are exact-URL only, a lookup walks `localFaviconCandidates`:
   the Shortcut's URL, then the site root under both schemes and with or
   without `www.` — the usual redirects — stopping at the first hit. All
   local; a Shortcut whose pages were visited only under other paths still
   misses (the cache can't be enumerated without the `history`
   permission).

Remote first, local second — not the reverse. The first version of this
decision was local-first (zero network when the cache answers), but
Chrome's cache mostly holds the 16/32 px icons a tab strip needs, so every
tile turned blurry. The local cache is a gap-filler for hosts the remote
service doesn't know (intranet, localhost, small or login-only sites), not
a privacy mode: with it on, the remote service is still contacted for
every shortcut.

The granted permission itself is the stored state of the toggle — no
localStorage entry, nothing in Import/Export.

## Consequences

- Google-subdomain shortcuts get their real product icons, sharp at 2×.
- Shortcut domains now go to Google instead of DuckDuckGo. The Firefox
  manifest's `data_collection_permissions` was corrected from `["none"]`
  to `["browsingActivity"]` (transmitting shortcut domains never matched
  "none" — a pre-existing inconsistency this change surfaced), and
  PRIVACY.md / docs/SUBMISSION.md now describe the favicon traffic
  accurately. Firefox prompts for consent on the next update.
- The demo and Firefox behave exactly as before, minus the DDG-specific
  low-quality results: remote icon, else the colored initial.
- Turning the local cache on re-probes tiles whose remote lookup missed,
  so tiles that settled on the initial get a second chance without a
  reload. Tiles showing a remote icon are left alone: the remote result is
  keyed by its own URL, independent of the toggle — resetting it would
  hide an already-loaded `<img>` whose load event never fires again.
