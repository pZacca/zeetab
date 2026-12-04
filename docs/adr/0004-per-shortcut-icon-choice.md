# 0004 — Per-shortcut icon choice: site favicon source, cache snapshots

Date: 2026-12-04
Status: accepted

## Context

ADR 0003's automatic chain (favicon service → Chrome cache → colored
initial) still gets some Shortcuts wrong: the service doesn't know a host,
or knows only a poor icon, and the user can see the site has a perfectly
good favicon. The only way out was uploading an image by hand.

## Decision

The Shortcut dialog shows the candidate icons side by side, previewed, and
the user picks one: **automatic** (the default), **site**, **chrome**
(Chrome cache, only when that setting is on), or **upload**.

- **Site** is a new Icon Source, `{ kind: "site" }`: the Shortcut's own
  `<origin>/favicon.ico` (port kept — local dev servers are a main case).
  Only the conventional path: finding `<link rel="icon">` would mean
  reading the page's HTML, which needs host permissions for every site.
  A tiny result is still shown — it is the site's real icon and the user
  chose it after seeing the preview — and a failure renders the initial.
- **Chrome** is not a new Icon Source. Choosing it captures the cached
  icon as a data URL and stores it as `upload`, held to the upload MIME
  and size limits: a frozen copy that renders without the permission or
  any network, and survives Export into Firefox or the Demo. (The service
  and the site can't be captured the same way: cross-origin without CORS,
  their bytes are unreadable to page script.)
- **Previews.** The URL the previews use is committed on blur, never per
  keystroke, so neither the favicon service nor a site sees half-typed
  hostnames. The automatic preview asks the favicon service, the same
  request saving would cause. The site is contacted **only** when the user
  clicks the site option, or when editing a Shortcut already set to it.

### Network policy exception

`CONTRIBUTING.md` rejects changes that add network calls. The site source
is accepted as an explicit exception: it is opt-in per Shortcut, triggered
by the user, and goes to the very site the Shortcut opens — no third party
learns anything new. `CONTRIBUTING.md`, `PRIVACY.md` and
`docs/SUBMISSION.md` say so.

### Schema: additive within v1

`{ kind: "site" }` is accepted by the v1 validator; `CONFIG_VERSION` stays
1. Every existing Config is still valid as-is, so upgrading runs no
conversion — there is nothing that could reset a user's Shortcuts. Bumping
to v2 would buy only a clearer error in older builds, at the cost of
making *every* new Export unimportable there (even ones without site
icons), plus the first real migration path (`migrate` is validate-only
today, `readConfig` treats any difference as corruption, Section imports
require an exact version).

## Consequences

- Shortcuts the automatic chain misses can get a real icon without a
  manual upload, including intranet and localhost ones.
- Older builds (≤ 0.3.0) reject an Import containing a site icon as an
  unrecognized shape rather than "newer version"; Exports without site
  icons still import everywhere. Matters only while the two stores, or the
  Demo and the stores, are on different versions.
- The first non-additive Config change will have to build the migration
  path this one avoided.
