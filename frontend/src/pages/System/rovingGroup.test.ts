import { describe, expect, it, vi } from 'vitest';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { rovingGroupKeyNav } from './rovingGroup';

function makeEvent(key: string, currentTarget: HTMLElement) {
  const preventDefault = vi.fn();
  const ev = {
    key,
    preventDefault,
    currentTarget,
  } as unknown as ReactKeyboardEvent<HTMLElement>;
  return { ev, preventDefault };
}

describe('rovingGroupKeyNav', () => {
  it('selects neighbor / ends and focuses matching data-roving-value', () => {
    const root = document.createElement('div');
    for (const v of ['overview', 'pipeline', 'charts']) {
      const btn = document.createElement('button');
      btn.dataset.rovingValue = v;
      btn.tabIndex = -1;
      root.appendChild(btn);
    }
    document.body.appendChild(root);
    const onSelect = vi.fn();
    const values = ['overview', 'pipeline', 'charts'] as const;

    const right = makeEvent('ArrowRight', root);
    rovingGroupKeyNav(right.ev, { values, active: 'overview', onSelect });
    expect(right.preventDefault).toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith('pipeline');
    expect(document.activeElement).toBe(root.querySelector('[data-roving-value="pipeline"]'));

    onSelect.mockClear();
    const wrap = makeEvent('ArrowLeft', root);
    rovingGroupKeyNav(wrap.ev, { values, active: 'overview', onSelect });
    expect(onSelect).toHaveBeenCalledWith('charts');

    onSelect.mockClear();
    const home = makeEvent('Home', root);
    rovingGroupKeyNav(home.ev, { values, active: 'charts', onSelect });
    expect(onSelect).toHaveBeenCalledWith('overview');

    onSelect.mockClear();
    const end = makeEvent('End', root);
    rovingGroupKeyNav(end.ev, { values, active: 'overview', onSelect });
    expect(onSelect).toHaveBeenCalledWith('charts');

    onSelect.mockClear();
    const other = makeEvent('Enter', root);
    rovingGroupKeyNav(other.ev, { values, active: 'overview', onSelect });
    expect(other.preventDefault).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();

    root.remove();
  });
});
