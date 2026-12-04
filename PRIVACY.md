# zeetab — Privacy Policy

_Last updated: August 31, 2026_

zeetab has no server and does not collect, store, sell, or share any user
data.

- **All data stays in your browser.** Your shortcuts, sections, and settings
  are stored locally using your browser's localStorage. They never leave
  your device and are not accessible to the developer.
- **No accounts, no analytics, no tracking.** zeetab has no server, no
  telemetry, and no third-party analytics of any kind.
- **The only network requests** are favicon lookups: for each shortcut you
  add, its icon may be fetched from Google's favicon service
  (`t3.gstatic.com`). The request contains only that shortcut's domain —
  never the full URL, and never who you are (the referrer is suppressed).
  If you upload a custom icon instead, it is stored locally and no request
  is made.
- **Optional, Chrome only:** settings offer "use chrome's local favicon
  cache". When you turn it on (granting Chrome's optional *"Read the icons
  of the websites you visit"* permission), shortcuts the favicon service
  above has no icon for get one from the browser's own favicon cache
  instead — reading it involves no network request. The favicon service
  is still contacted for every shortcut, as above.
- **Import/export** is a local file operation that you trigger explicitly.

If this policy ever changes, the change will be visible in this file's
public history: https://github.com/pZacca/zeetab/commits/main/PRIVACY.md

Questions: open an issue at https://github.com/pZacca/zeetab/issues
