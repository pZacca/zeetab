# Store submission checklist

Artifacts (run `npm run zip && npm run zip:firefox`):

- `.output/zeetab-<version>-chrome.zip` → Chrome Web Store
- `.output/zeetab-<version>-firefox.zip` → AMO (upload)
- `.output/zeetab-<version>-sources.zip` → AMO (source code upload, required
  because the build is bundled/minified)

## Listing copy (both stores)

- **Name:** zeetab
- **Summary:** A minimal new tab with shortcut sections.
- **Description:** Replaces your new tab page with a fast, offline grid of
  shortcuts. Group them into collapsible sections, drag & drop to reorder,
  upload custom icons, and move your config — or a single section — anywhere
  with JSON import/export. No account, no server, no tracking — everything
  stays in your browser. Try it first at https://zeetab.zacca.dev.
- **Category:** Productivity / Workflow
- **Homepage:** https://github.com/pZacca/zeetab

## Privacy declarations

- Permissions requested: `chrome_url_overrides.newtab`, plus (Chrome only)
  **optional** `favicon` — the opt-in "use chrome's local favicon cache"
  setting. CWS justification: *"Optional setting that fills in icons for
  shortcuts the remote favicon service doesn't know, reading them from
  Chrome's local favicon cache."* It is never requested at install; only
  via the settings toggle.
- Remote requests: favicon images are loaded from `t3.gstatic.com`
  (Google's favicon service) for the domains of shortcuts the user added —
  domain only, no path/query, no referrer. For shortcuts where the user
  explicitly picked the "site" icon, `/favicon.ico` is loaded from that
  site itself (the shortcut's own origin, no referrer). No other network
  traffic; no analytics.
- Data collection: zeetab itself collects nothing (CWS "privacy practices"
  form: no data collected). AMO questionnaire / manifest
  `data_collection_permissions`: **browsingActivity** (required) — shortcut
  domains are transmitted to the favicon service, which is "data
  transmission" under Mozilla's definition. Firefox shows this as a consent
  prompt on install/update.

## Per-release checklist

Both listings are live (CWS `okigemonkljchelokiilmfhdapecckel`, AMO
`zeetab@zacca.dev` — the ID is in the manifest). For every release:

- [ ] `npm run screenshots` — regenerates `docs/store-assets/*.png`
      (1280×800, from the demo build). Re-upload only the images whose UI
      changed; check for letter-tile fallbacks if the network was flaky.
- [ ] Upload the same version to both stores — CWS cannot downgrade a
      published version, so a mismatch is permanent until the next release.
- [ ] If the listing copy above changed, paste it into both stores; the
      stores don't read this file.
- [ ] Privacy declarations unchanged (no new permissions, no new network
      calls) — re-confirm the CWS privacy form and AMO questionnaire only if
      they were. (They DID change in the release that introduced the
      gstatic favicon service + optional `favicon` permission: re-do both
      forms for that one.)

## AMO source-code notes (reviewer instructions)

Build reproducibly with:

```
npm ci
npm run zip:firefox
```

Node 24, npm 11. The zip under `.output/` matches the upload.
