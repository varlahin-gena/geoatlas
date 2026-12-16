import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  persistSidebarCollapsed,
  readSidebarCollapsed,
  SIDEBAR_COLLAPSED_KEY,
  useAdminRailNarrow,
  useSidebarCollapsed,
} from './useSidebarCollapsed';

function memStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key() {
      return null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('readSidebarCollapsed', () => {
  it('prefers the shared key', () => {
    const s = memStorage({
      [SIDEBAR_COLLAPSED_KEY]: '0',
      'nm.mapSidebarCollapsed': '1',
    });
    expect(readSidebarCollapsed(s)).toBe(false);
  });

  it('migrates legacy map key', () => {
    const s = memStorage({ 'nm.mapSidebarCollapsed': '1' });
    expect(readSidebarCollapsed(s)).toBe(true);
    expect(s.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('1');
  });

  it('migrates legacy admin key', () => {
    const s = memStorage({ 'nm.adminSidebarCollapsed': '1' });
    expect(readSidebarCollapsed(s)).toBe(true);
  });
});

describe('persistSidebarCollapsed', () => {
  it('writes shared key and clears legacy', () => {
    const s = memStorage({
      'nm.mapSidebarCollapsed': '1',
      'nm.adminSidebarCollapsed': '0',
    });
    persistSidebarCollapsed(true, s);
    expect(s.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('1');
    expect(s.getItem('nm.mapSidebarCollapsed')).toBeNull();
    expect(s.getItem('nm.adminSidebarCollapsed')).toBeNull();
  });
});

describe('useSidebarCollapsed', () => {
  it('keeps multiple hook callers in sync after toggle', () => {
    const a = renderHook(() => useSidebarCollapsed());
    const b = renderHook(() => useSidebarCollapsed());
    const before = a.result.current.collapsed;
    expect(b.result.current.collapsed).toBe(before);

    act(() => {
      a.result.current.toggle();
    });

    expect(a.result.current.collapsed).toBe(!before);
    expect(b.result.current.collapsed).toBe(!before);
  });

  it('collapse forces closed', () => {
    const { result } = renderHook(() => useSidebarCollapsed());
    act(() => {
      result.current.expand();
    });
    expect(result.current.collapsed).toBe(false);
    act(() => {
      result.current.collapse();
    });
    expect(result.current.collapsed).toBe(true);
  });

  it('persists preference to the shared key', () => {
    const { result } = renderHook(() => useSidebarCollapsed());
    act(() => {
      result.current.expand();
    });
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('0');
    act(() => {
      result.current.collapse();
    });
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('1');
  });
});

describe('useAdminRailNarrow', () => {
  it('reads the 860px media query without writing the stored flag', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 860px)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
    }));
    const { result } = renderHook(() => useAdminRailNarrow());
    expect(result.current).toBe(true);
    vi.unstubAllGlobals();
  });
});
