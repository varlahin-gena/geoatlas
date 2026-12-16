import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';

export type DirtyGuardMode = 'native' | 'external';

/**
 * Blocks in-app navigation (Link, navigate, back/forward) and tab close/refresh
 * while `dirty` is true. Requires a data router (`createBrowserRouter`).
 *
 * `native` (default): browser `confirm` dialog.
 * `external`: page owns the confirm UI; use returned `proceed` / `reset`.
 */
export function useDirtyNavigationGuard(
  dirty: boolean,
  message: string,
  mode: DirtyGuardMode = 'native',
): { blocked: boolean; proceed: () => void; reset: () => void } {
  const blocker = useBlocker(dirty);

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (mode === 'external') return;
    if (window.confirm(message)) blocker.proceed();
    else blocker.reset();
  }, [blocker, message, mode]);

  useEffect(() => {
    if (!dirty) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, [dirty]);

  return {
    blocked: blocker.state === 'blocked',
    proceed: () => {
      if (blocker.state === 'blocked') blocker.proceed();
    },
    reset: () => {
      if (blocker.state === 'blocked') blocker.reset();
    },
  };
}
