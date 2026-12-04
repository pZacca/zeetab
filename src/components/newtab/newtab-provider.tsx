"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  use,
  type ReactNode,
} from "react";
import type { Config, Section, Shortcut } from "@/lib/newtab/types";
import { DEFAULT_SECTION_ID, emptyConfig } from "@/lib/newtab/defaults";
import { createStore, attachStorageSync } from "@/lib/newtab/store";
import {
  appendImportedSection,
  exportFilename,
  sectionExportFilename,
  serializeExport,
  serializeSectionExport,
} from "@/lib/newtab/import-export";
import { moveShortcut as moveShortcutInConfig } from "@/lib/newtab/shortcut-move";
import {
  hasLocalFaviconPermission,
  onLocalFaviconPermissionChange,
  removeLocalFaviconPermission,
  requestLocalFaviconPermission,
  supportsLocalFavicons,
} from "@/lib/newtab/favicon-local";
import {
  readPreferences,
  setConfirmCrossSectionMove as setConfirmCrossSectionMoveInStorage,
  setShowDefaultSection as setShowDefaultSectionInStorage,
  type Preferences,
} from "@/lib/newtab/preferences";

function downloadJson(contents: string, filename: string) {
  const blob = new Blob([contents], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export type Actions = {
  addShortcut: (sectionId: string, data: Omit<Shortcut, "id">) => void;
  updateShortcut: (id: string, patch: Partial<Omit<Shortcut, "id">>) => void;
  deleteShortcut: (id: string) => void;
  moveShortcut: (
    id: string,
    to: { sectionId: string; index?: number }
  ) => void;

  addSection: (name: string) => string;
  renameSection: (id: string, name: string) => void;
  toggleSectionCollapse: (id: string) => void;
  deleteSection: (id: string) => void;
  reorderSections: (orderedIds: string[]) => void;
  importSection: (section: Section) => void;
  exportSection: (sectionId: string) => void;

  replaceConfig: (config: Config) => void;
  exportConfig: () => void;
  reset: () => void;

  setConfirmCrossSectionMove: (value: boolean) => void;
  setShowDefaultSection: (value: boolean) => void;
  /** Toggle Chrome's local favicon cache. Turning it on prompts for the
   * optional "favicon" permission, so it must be called from a
   * user-gesture handler; the state settles to what Chrome granted. */
  setLocalFavicons: (value: boolean) => void;
};

export type Meta = {
  version: 1;
  storageUnavailable: boolean;
  quotaExceeded: boolean;
};

type ContextValue = {
  state: { config: Config; preferences: Preferences };
  actions: Actions;
  meta: Meta;
  /** Chrome-only, device-local (the granted permission IS the stored
   * state — nothing in localStorage, nothing in Import/Export).
   * `supported` is false on Firefox and the web demo. */
  localFavicons: { supported: boolean; enabled: boolean };
};

// eslint-disable-next-line unicorn/no-null
const NewtabContext = createContext<ContextValue | null>(null);

export function useNewtab(): ContextValue {
  const ctx = use(NewtabContext);
  if (!ctx) throw new Error("useNewtab must be used within NewtabProvider");
  return ctx;
}

export function NewtabProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createStore);

  const config =
    useSyncExternalStore(
      store.subscribe,
      store.getSnapshot,
      store.getServerSnapshot
    ) ?? emptyConfig();

  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  // Device-local, outside the Config: its own storage key, no migration, no
  // cross-tab store — just lazy-init from storage plus a setter that writes
  // through and updates local state so the modal and settings sheet render
  // the same value.
  const [preferences, setPreferences] = useState<Preferences>(readPreferences);

  // Source of truth is chrome.permissions itself; this state only mirrors
  // it for rendering. Async on purpose: contains() is a Promise API.
  const [localFaviconsSupported] = useState(supportsLocalFavicons);
  const [localFaviconsEnabled, setLocalFaviconsEnabled] = useState(false);

  useEffect(() => {
    if (!localFaviconsSupported) return;
    let cancelled = false;
    hasLocalFaviconPermission().then((granted) => {
      if (!cancelled) setLocalFaviconsEnabled(granted);
    });
    // Other tabs share the permission but not this state.
    const unsubscribe = onLocalFaviconPermissionChange(setLocalFaviconsEnabled);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [localFaviconsSupported]);

  useEffect(() => attachStorageSync(store), [store]);

  const applyWrite = useCallback(
    (updater: (prev: Config) => Config) => {
      const result = store.set(updater);
      if (result.ok) {
        setQuotaExceeded(false);
      } else {
        if (result.reason === "quota") setQuotaExceeded(true);
        if (result.reason === "unavailable") setStorageUnavailable(true);
      }
    },
    [store]
  );

  const actions = useMemo<Actions>(
    () => ({
      addShortcut: (sectionId, data) =>
        applyWrite((prev) => ({
          ...prev,
          sections: prev.sections.map((s) =>
            s.id === sectionId
              ? {
                  ...s,
                  shortcuts: [
                    ...s.shortcuts,
                    { id: crypto.randomUUID(), ...data },
                  ],
                }
              : s
          ),
        })),

      updateShortcut: (id, patch) =>
        applyWrite((prev) => ({
          ...prev,
          sections: prev.sections.map((s) => ({
            ...s,
            shortcuts: s.shortcuts.map((t) =>
              t.id === id ? { ...t, ...patch } : t
            ),
          })),
        })),

      deleteShortcut: (id) =>
        applyWrite((prev) => ({
          ...prev,
          sections: prev.sections.map((s) => ({
            ...s,
            shortcuts: s.shortcuts.filter((t) => t.id !== id),
          })),
        })),

      moveShortcut: (id, to) =>
        applyWrite((prev) => moveShortcutInConfig(prev, id, to)),

      addSection: (name) => {
        const id = crypto.randomUUID();
        applyWrite((prev) => ({
          ...prev,
          sections: [
            ...prev.sections,
            { id, name, collapsed: false, shortcuts: [] },
          ],
        }));
        return id;
      },

      renameSection: (id, name) =>
        applyWrite((prev) => ({
          ...prev,
          sections: prev.sections.map((s) =>
            s.id === id && s.name !== null ? { ...s, name } : s
          ),
        })),

      toggleSectionCollapse: (id) =>
        applyWrite((prev) => ({
          ...prev,
          sections: prev.sections.map((s) =>
            s.id === id ? { ...s, collapsed: !s.collapsed } : s
          ),
        })),

      deleteSection: (id) =>
        applyWrite((prev) => {
          if (id === DEFAULT_SECTION_ID) return prev;
          if (!prev.sections.some((s) => s.id === id)) return prev;
          // Deleting a Section deletes its Shortcuts with it — nothing is
          // relocated, so both confirmation dialogs must say so.
          return {
            ...prev,
            sections: prev.sections.filter((s) => s.id !== id),
          };
        }),

      reorderSections: (orderedIds) =>
        applyWrite((prev) => {
          const byId = new Map(prev.sections.map((s) => [s.id, s]));
          const def = byId.get(DEFAULT_SECTION_ID);
          if (!def) return prev;
          const rest = orderedIds
            .filter((id) => id !== DEFAULT_SECTION_ID)
            .map((id) => byId.get(id))
            .filter(
              (s): s is Config["sections"][number] => s !== undefined
            );
          const presentIds = new Set([
            DEFAULT_SECTION_ID,
            ...rest.map((s) => s.id),
          ]);
          const missing = prev.sections.filter((s) => !presentIds.has(s.id));
          return { ...prev, sections: [def, ...rest, ...missing] };
        }),

      importSection: (section) =>
        applyWrite((prev) =>
          appendImportedSection(prev, section, () => crypto.randomUUID())
        ),

      exportSection: (sectionId) => {
        const section = config.sections.find((s) => s.id === sectionId);
        if (!section) return;
        downloadJson(
          serializeSectionExport(section),
          sectionExportFilename(section)
        );
      },

      replaceConfig: (next) => {
        applyWrite(() => next);
      },

      exportConfig: () =>
        downloadJson(serializeExport(config), exportFilename()),

      reset: () => applyWrite(() => emptyConfig()),

      setConfirmCrossSectionMove: (value) =>
        setPreferences(setConfirmCrossSectionMoveInStorage(value)),

      setShowDefaultSection: (value) =>
        setPreferences(setShowDefaultSectionInStorage(value)),

      setLocalFavicons: (value) => {
        // request() must run inside the user gesture that flipped the
        // toggle — no awaits before it.
        const settle = value
          ? requestLocalFaviconPermission()
          : removeLocalFaviconPermission().then((removed) => !removed);
        settle
          .then(setLocalFaviconsEnabled)
          .catch(() => setLocalFaviconsEnabled(false));
      },
    }),
    [applyWrite, config]
  );

  const value = useMemo<ContextValue>(
    () => ({
      state: { config, preferences },
      actions,
      meta: { version: 1, storageUnavailable, quotaExceeded },
      localFavicons: {
        supported: localFaviconsSupported,
        enabled: localFaviconsEnabled,
      },
    }),
    [
      config,
      preferences,
      actions,
      storageUnavailable,
      quotaExceeded,
      localFaviconsSupported,
      localFaviconsEnabled,
    ]
  );

  return (
    <NewtabContext.Provider value={value}>{children}</NewtabContext.Provider>
  );
}
