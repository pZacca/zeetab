import { defineConfig } from "wxt";
import tailwindcss from "@tailwindcss/vite";
// Type-only: pulls in @wxt-dev/module-react's `react` key augmentation of
// wxt's InlineConfig.
import type {} from "@wxt-dev/module-react";

export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-react"],
  react: {
    vite: { babel: { plugins: ["babel-plugin-react-compiler"] } },
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  zip: {
    // The AMO sources zip takes every file not excluded here, gitignored or
    // not: keep the demo build and local agent tooling out of it.
    excludeSources: ["dist-demo/**", "skills-lock.json"],
  },
  manifest: ({ browser }) => ({
    name: "zeetab",
    description: "A minimal new tab with shortcut sections.",
    homepage_url: "https://github.com/pZacca/zeetab",
    ...(browser === "chrome"
      ? {
          // Opt-in local favicon cache (settings → preferences). Optional
          // on purpose: a *required* "favicon" permission would show a new
          // warning on update ("Read the icons of the websites you visit")
          // and could disable the extension for existing users until they
          // accept it. See docs/adr/0003.
          optional_permissions: ["favicon"],
        }
      : {}),
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            gecko: {
              id: "zeetab@zacca.dev",
              // Firefox built-in data consent. Favicon lookups send each
              // Shortcut's domain to the favicon service, which is data
              // transmission under Mozilla's definition — "browsingActivity"
              // is the closest category (specific URLs/domains). zeetab
              // still has no server and collects nothing itself.
              // https://mzl.la/firefox-builtin-data-consent
              data_collection_permissions: { required: ["browsingActivity"] },
            },
          },
        }
      : {}),
  }),
});
