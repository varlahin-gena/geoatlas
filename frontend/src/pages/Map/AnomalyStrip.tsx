import type { AnomalySummary } from '@/api/anomalies';

/** Alert counts on the map. Opens the on-map peek panel (full page is secondary). */
export function AnomalyStrip({
  summary,
  open,
  onToggle,
}: {
  summary: AnomalySummary | null;
  open: boolean;
  onToggle: () => void;
}) {
  if (!summary) return null;

  if (!summary.enabled) {
    return (
      <div className="anomaly-strip is-off" role="status">
        Детектор аномалий выключен
      </div>
    );
  }

  if (summary.learning && !summary.total) {
    return (
      <div className="anomaly-strip is-quiet" role="status">
        Обучение базовой линии аномалий…
      </div>
    );
  }

  const high = summary.high || 0;
  const warn = summary.warn || 0;
  const total = summary.total || 0;

  if (!total) {
    return (
      <div className="anomaly-strip is-quiet" role="status">
        Нет аномалий
      </div>
    );
  }

  const parts: string[] = [];
  if (high) parts.push(`${high} критично`);
  if (warn) parts.push(`${warn} предупреждения`);
  if (!parts.length) parts.push(`${total} аномалий`);
  return (
    <button
      type="button"
      className={`anomaly-strip${high ? ' is-high' : ' is-warn'}${open ? ' is-open' : ''}`}
      aria-expanded={open}
      aria-haspopup="dialog"
      onClick={onToggle}
    >
      <svg
        className="anomaly-strip-icon"
        viewBox="0 0 256 256"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M236.8,188.09,149.35,36.22h0a24.76,24.76,0,0,0-42.7,0L19.2,188.09a23.51,23.51,0,0,0,0,23.72A24.35,24.35,0,0,0,40.55,224h174.9a24.35,24.35,0,0,0,21.33-12.19A23.51,23.51,0,0,0,236.8,188.09ZM222.93,203.8a8.5,8.5,0,0,1-7.48,4.2H40.55a8.5,8.5,0,0,1-7.48-4.2,7.59,7.59,0,0,1,0-7.72L120.52,44.21a8.75,8.75,0,0,1,15,0l87.45,151.87A7.59,7.59,0,0,1,222.93,203.8ZM120,144V104a8,8,0,0,1,16,0v40a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,180Z" />
      </svg>
      {parts.join(', ')}
      <span className="anomaly-strip-action">{open ? 'Скрыть' : 'Открыть'}</span>
    </button>
  );
}
