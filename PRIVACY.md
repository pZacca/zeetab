# zeetab — Privacy Policy

_Last updated: December 4, 2026_

zeetab has no server and does not collect, store, sell, or share any user
data.

- **All data stays in your browser.** Your shortcuts, sections, and settings
  are stored locally using your browser's localStorage. They never leave
  your device and are not accessible to the developer.
- **No accounts, no analytics, no tracking.** zeetab has no server, no
  telemetry, and no third-party analytics of any kind.
- **The only network requests** are favicon lookups: for each shortcut you
  add, its icon may be fetched from Google's favicon service
  (`t3.gstatic.com`) — also while you add or edit it, to preview the icon.
  The request contains only that shortcut's domain — never the full URL,
  and never who you are (the referrer is suppressed). If you upload a
  custom icon instead, it is stored locally and new tabs make no request
  for it (the editor still previews the automatic icon while you add or
  edit it).
- **Optional, per shortcut: the site's own icon.** When adding or editing
  a shortcut you can pick "site" as its icon. zeetab then loads that
  site's `/favicon.ico` directly from the site itself — the same site the
  shortcut opens, no third party, referrer suppressed. Nothing is
  requested from the site until you click that option; once chosen, the
  icon is loaded from the site each time a new tab opens.
- **Optional, Chrome only:** settings offer "use chrome's local favicon
  cache". When you turn it on (granting Chrome's optional *"Read the icons
  of the websites you visit"* permission), shortcuts the favicon service
  above has no icon for get one from the browser's own favicon cache
  instead — reading it involves no network request. The favicon service
  is still contacted for every shortcut, as above. When adding or editing
  a shortcut you can also pick the cached icon itself; it is then stored
  with the shortcut like an uploaded image.
- **Import/export** is a local file operation that you trigger explicitly.

If this policy ever changes, the change will be visible in this file's
public history: https://github.com/pZacca/zeetab/commits/main/PRIVACY.md

Questions: open an issue at https://github.com/pZacca/zeetab/issues
