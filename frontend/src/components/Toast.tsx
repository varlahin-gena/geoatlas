import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ToastKind = 'info' | 'success' | 'error' | 'warn' | string;

export type ToastOptions = {
  action?: { label: string; onClick: () => void };
};

export interface ToastEntry {
  id: string;
  msg: string;
  kind: string;
  at: number;
  /** In-memory only — not restored from sessionStorage. */
  actionLabel?: string;
}

const TOAST_STORE_KEY = 'nm.toasts.v1';
const TOAST_STORE_MAX = 30;
const TOAST_MSG_MAX = 2000;

function sanitize(entry: Partial<ToastEntry> | null | undefined): ToastEntry | null {
  if (!entry || typeof entry !== 'object') return null;
  const id = entry.id != null ? String(entry.id) : '';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  let kind = entry.kind != null ? String(entry.kind) : '';
  if (kind && !/^[A-Za-z0-9_-]{1,32}$/.test(kind)) kind = '';
  let msg = entry.msg == null ? '' : String(entry.msg);
  if (msg.length > TOAST_MSG_MAX) msg = msg.slice(0, TOAST_MSG_MAX) + '…';
  return { id, msg, kind, at: Number(entry.at) || 0 };
}

function readStore(): ToastEntry[] {
  try {
    const raw = sessionStorage.getItem(TOAST_STORE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.map(sanitize).filter((e): e is ToastEntry => !!e);
  } catch {
    return [];
  }
}

function writeStore(items: ToastEntry[]) {
  try {
    if (!items.length) {
      sessionStorage.removeItem(TOAST_STORE_KEY);
      return;
    }
    // Persist msg/kind only — action handlers are session-ephemeral.
    const persisted = items.slice(-TOAST_STORE_MAX).map(({ id, msg, kind, at }) => ({
      id,
      msg,
      kind,
      at,
    }));
    sessionStorage.setItem(TOAST_STORE_KEY, JSON.stringify(persisted));
  } catch {
    /* ignore */
  }
}

interface ToastContextValue {
  toasts: ToastEntry[];
  /** Returns toast id when created (for dismiss-on-recovery). */
  toast: (msg: string, kind?: ToastKind, opts?: ToastOptions) => string | undefined;
  dismiss: (id: string) => void;
  dismissAll: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>(() => readStore());
  const stackRef = useRef<HTMLDivElement | null>(null);
  const [overflowing, setOverflowing] = useState(false);
  const actionHandlersRef = useRef<Map<string, () => void>>(new Map());

  useEffect(() => {
    writeStore(toasts);
  }, [toasts]);

  const toast = useCallback((msg: string, kind: ToastKind = '', opts?: ToastOptions) => {
    const entry = sanitize({
      id: `t${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      msg,
      kind: kind ? String(kind) : '',
      at: Date.now(),
    });
    if (!entry) return undefined;
    const label = opts?.action?.label?.trim();
    if (label && opts?.action?.onClick) {
      entry.actionLabel = label.slice(0, 48);
      actionHandlersRef.current.set(entry.id, opts.action.onClick);
    }
    setToasts((prev) => [...prev, entry]);
    return entry.id;
  }, []);

  const dismiss = useCallback((id: string) => {
    actionHandlersRef.current.delete(id);
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const dismissAll = useCallback(() => {
    actionHandlersRef.current.clear();
    setToasts([]);
  }, []);

  useLayoutEffect(() => {
    const stack = stackRef.current;
    if (!stack) {
      setOverflowing(false);
      return;
    }

    const check = () => {
      setOverflowing(stack.scrollHeight > stack.clientHeight + 1);
    };

    check();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(stack);
    window.addEventListener('resize', check);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [toasts]);

  const value = useMemo(
    () => ({ toasts, toast, dismiss, dismissAll }),
    [toasts, toast, dismiss, dismissAll],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-host" aria-live="polite">
        <div className="toast-stack" ref={stackRef}>
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`toast${t.kind ? ` ${t.kind}` : ''}`}
              data-toast-id={t.id}
              role={t.kind === 'error' ? 'alert' : 'status'}
            >
              <button
                type="button"
                className="toast-close"
                aria-label="Закрыть"
                title="Закрыть"
                onClick={() => dismiss(t.id)}
              >
                ×
              </button>
              <div className="toast-body">{t.msg}</div>
              {t.actionLabel ? (
                <button
                  type="button"
                  className="toast-action"
                  onClick={() => {
                    const fn = actionHandlersRef.current.get(t.id);
                    dismiss(t.id);
                    fn?.();
                  }}
                >
                  {t.actionLabel}
                </button>
              ) : null}
            </div>
          ))}
        </div>
        {overflowing ? (
          <button
            type="button"
            className="toast-dismiss-all"
            onClick={dismissAll}
          >
            Закрыть все уведомления
          </button>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
