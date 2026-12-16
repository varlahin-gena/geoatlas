import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

/** Move focus inside a composite (tablist / toolbar). No page-level hotkeys. */
export function rovingGroupKeyNav<T extends string>(
  e: ReactKeyboardEvent<HTMLElement>,
  opts: {
    values: readonly T[];
    active: T;
    onSelect: (value: T) => void;
  },
): void {
  const { values, active, onSelect } = opts;
  if (values.length === 0) return;
  const key = e.key;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;

  const i = values.indexOf(active);
  const cur = i >= 0 ? i : 0;
  let next = cur;
  if (key === 'ArrowLeft') next = cur <= 0 ? values.length - 1 : cur - 1;
  else if (key === 'ArrowRight') next = cur >= values.length - 1 ? 0 : cur + 1;
  else if (key === 'Home') next = 0;
  else next = values.length - 1;

  const value = values[next];
  if (value == null) return;
  e.preventDefault();
  onSelect(value);
  const root = e.currentTarget;
  const el =
    root.querySelector<HTMLElement>(`[data-roving-value="${CSS.escape(value)}"]`) ||
    root.querySelector<HTMLElement>(`[data-tab="${CSS.escape(value)}"]`) ||
    root.querySelector<HTMLElement>(`[data-period="${CSS.escape(value)}"]`);
  el?.focus();
}
