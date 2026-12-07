import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { AnomalyEvent } from '@/api/anomalies';
import {
  eventCodeLabel,
  investigateHref,
  relTime,
  severityLabel,
} from '@/pages/Anomalies/anomalyDisplay';

type Props = {
  open: boolean;
  onClose: () => void;
  items: AnomalyEvent[];
  loading?: boolean;
  onShowOnMap: (item: AnomalyEvent) => void;
  onAck: (fingerprint: string) => void | Promise<void>;
};

export function AnomalyPeekPanel({ open, onClose, items, loading, onShowOnMap, onAck }: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    panelRef.current?.querySelector<HTMLElement>('button, a')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      className="anomaly-panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
    >
      <div className="anomaly-panel-head">
        <strong id={titleId}>Аномалии</strong>
        <div className="anomaly-panel-head-actions">
          <Link to="/anomalies" className="btn sm" onClick={onClose}>
            Все аномалии
          </Link>
          <button type="button" className="btn sm" onClick={onClose} aria-label="Закрыть">
            Закрыть
          </button>
        </div>
      </div>
      {loading ? (
        <p className="anomaly-panel-empty" aria-live="polite">
          Загрузка…
        </p>
      ) : items.length === 0 ? (
        <p className="anomaly-panel-empty">Нет активных аномалий</p>
      ) : (
        <ul className="anomaly-panel-list">
          {items.slice(0, 20).map((item) => {
            const fp = item.fingerprint || '';
            const sev = item.severity || '';
            return (
              <li key={fp || item.title} className={`anomaly-item${sev === 'high' ? ' sev-high' : ''}`}>
                <div className="anomaly-item-title">{item.title || 'Алерт'}</div>
                <div className="anomaly-item-meta">
                  <span>{eventCodeLabel(item)}</span>
                  <span>{severityLabel(sev)}</span>
                  <span>{relTime(item.detected_at)}</span>
                </div>
                <div className="anomaly-item-actions">
                  <button
                    type="button"
                    className="btn sm primary"
                    disabled={!item.map}
                    onClick={() => onShowOnMap(item)}
                  >
                    На карте
                  </button>
                  {fp ? (
                    <Link to={investigateHref(fp)} className="btn sm" onClick={onClose}>
                      Разбор
                    </Link>
                  ) : null}
                  {fp ? (
                    <button type="button" className="btn sm" onClick={() => void onAck(fp)}>
                      Скрыть
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
