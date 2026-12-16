import { useCallback, useEffect, useSyncExternalStore } from 'react';

/** Shared across Map and Admin shells. */
export const SIDEBAR_COLLAPSED_KEY = 'nm.sidebarCollapsed';

const LEGACY_KEYS = ['nm.adminSidebarCollapsed', 'nm.mapSidebarCollapsed'] as const;

/** Pure read for tests and boot. Migrates legacy keys once. */
export function readSidebarCollapsed(storage: Storage = localStorage): boolean {
  try {
    const cur = storage.getItem(SIDEBAR_COLLAPSED_KEY);
    if (cur === '1') return true;
    if (cur === '0') return false;
    for (const key of LEGACY_KEYS) {
      if (storage.getItem(key) === '1') {
        storage.setItem(SIDEBAR_COLLAPSED_KEY, '1');
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function persistSidebarCollapsed(next: boolean, storage: Storage = localStorage) {
  try {
    storage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
    for (const key of LEGACY_KEYS) {
      storage.removeItem(key);
    }
  } catch {
    /* ignore */
  }
}

type Listener = () => void;

/** Module store so AdminSidebar / MapPage / NavSections share one collapsed flag. */
let collapsedSnapshot = readSidebarCollapsed();
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener();
}

function hydrateFromStorage() {
  const next = readSidebarCollapsed();
  if (next === collapsedSnapshot) return false;
  collapsedSnapshot = next;
  return true;
}

function subscribe(listener: Listener) {
  listeners.add(listener);
  if (hydrateFromStorage()) {
    // Preference changed on disk (other tab / late storage) — notify after subscribe.
    queueMicrotask(() => emit());
  }
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return collapsedSnapshot;
}

function getServerSnapshot() {
  return false;
}

function setCollapsed(next: boolean) {
  if (next === collapsedSnapshot) return;
  collapsedSnapshot = next;
  persistSidebarCollapsed(next);
  emit();
}

/** Cross-tab + focus re-sync so the last saved rail state wins. */
function useStorageResync() {
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea && e.storageArea !== localStorage) return;
      if (e.key != null && e.key !== SIDEBAR_COLLAPSED_KEY && !LEGACY_KEYS.includes(e.key as (typeof LEGACY_KEYS)[number])) {
        return;
      }
      if (hydrateFromStorage()) emit();
    };
    const onFocus = () => {
      if (hydrateFromStorage()) emit();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
}

/** One collapse preference for map + admin sidebars (shared across hook callers). */
export function useSidebarCollapsed() {
  useStorageResync();
  const collapsed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const toggle = useCallback(() => {
    setCollapsed(!getSnapshot());
  }, []);

  const collapse = useCallback(() => {
    setCollapsed(true);
  }, []);

  const expand = useCallback(() => {
    setCollapsed(false);
  }, []);

  return { collapsed, toggle, collapse, expand, setCollapsed };
}

/** Admin pages collapse the persistent rail at this width (users directory cards). */
const ADMIN_RAIL_NARROW_QUERY = '(max-width: 860px)';

function subscribeNarrow(onStoreChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(ADMIN_RAIL_NARROW_QUERY);
  if (typeof mq.addEventListener !== 'function') return () => {};
  const onChange = () => onStoreChange();
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

function narrowSnapshot() {
  if (typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(ADMIN_RAIL_NARROW_QUERY).matches;
}

/** True when the admin rail should stay icon-only. Does not write the stored preference. */
export function useAdminRailNarrow() {
  return useSyncExternalStore(subscribeNarrow, narrowSnapshot, () => false);
}
