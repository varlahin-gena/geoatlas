import { useEffect } from 'react';
import type { DetailState, SeriesPoint } from './mapTypes';

function sparklinePolylines(points: SeriesPoint[]) {
  const w = 280;
  const h = 48;
  const pad = 2;
  let max = 1;
  for (const p of points) {
    const t = (p.allowed || 0) + (p.blocked || 0) || p.total || 0;
    if (t > max) max = t;
  }
  const n = points.length;
  const step = n <= 1 ? w : (w - pad * 2) / (n - 1);
  const toPoints = (key: 'allowed' | 'blocked') =>
    points
      .map((p, i) => {
        const v = p[key] || 0;
        const x = pad + i * step;
        const y = h - pad - (v / max) * (h - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  return { w, h, allowed: toPoints('allowed'), blocked: toPoints('blocked') };
}

function DetailSparkline({ detail }: { detail: DetailState }) {
  if (detail.kind !== 'country') return null;

  if (detail.sparklineLoading) {
    return (
      <>
        <div className="detail-section-title">Динамика</div>
        <div className="detail-sparkline">
          <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Загрузка ряда…</div>
        </div>
      </>
    );
  }

  if (detail.sparklineError) {
    return (
      <>
        <div className="detail-section-title">Динамика</div>
        <div className="detail-sparkline">
          <div style={{ color: 'var(--red)', fontSize: 11 }} role="alert">
            Ряд недоступен: {detail.sparklineError}
          </div>
        </div>
      </>
    );
  }

  const points = detail.sparklinePoints;
  if (!points) return null;

  if (!points.length) {
    return (
      <>
        <div className="detail-section-title">Динамика</div>
        <div className="detail-sparkline">
          <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Нет данных ряда</div>
        </div>
      </>
    );
  }

  const poly = sparklinePolylines(points);

  return (
    <>
      {detail.bucketSec != null ? (
        <div className="detail-section-title">Динамика (шаг {detail.bucketSec} с)</div>
      ) : null}
      <div className="detail-sparkline">
        <svg viewBox={`0 0 ${poly.w} ${poly.h}`} preserveAspectRatio="none" aria-hidden="true">
          <polyline
            fill="none"
            stroke="var(--green)"
            strokeWidth="1.5"
            points={poly.allowed}
          />
          <polyline
            fill="none"
            stroke="var(--red)"
            strokeWidth="1.5"
            points={poly.blocked}
          />
        </svg>
        <div className="detail-sparkline-legend">
          <span>
            <i style={{ background: 'var(--green)' }} />
            Разрешено
          </span>
          <span>
            <i style={{ background: 'var(--red)' }} />
            Заблокировано
          </span>
        </div>
      </div>
    </>
  );
}

export function MapDetailPanel({
  detail,
  onClose,
}: {
  detail: DetailState | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!detail) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [detail, onClose]);

  if (!detail) return null;

  return (
    <aside
      className="detail-panel open"
      aria-label="Детали связи"
    >
      <div className="detail-header">
        <h3>{detail.title || 'Детали'}</h3>
        <button
          className="close-btn"
          type="button"
          aria-label="Закрыть панель деталей"
          onClick={onClose}
        >
          ✕
        </button>
      </div>
      {detail.actions?.length ? (
        <div className="detail-actions">
          {detail.actions.map((a) => (
            <button
              key={a.label}
              type="button"
              className="detail-action-btn"
              onClick={a.onClick}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="detail-body">
        {detail.hero ? (
          <div className="detail-hero">
            {detail.hero.statusLabel ? (
              <div
                className={`detail-hero-status${detail.hero.statusColor ? ` ${detail.hero.statusColor}` : ''}`}
              >
                {detail.hero.statusLabel}
              </div>
            ) : null}
            {detail.hero.metrics?.length ? (
              <div className="detail-hero-metrics">
                {detail.hero.metrics.map((m) => (
                  <div key={m.label} className="detail-hero-metric">
                    <span className="detail-hero-metric-label">{m.label}</span>
                    <span className={`detail-hero-metric-value${m.color ? ` ${m.color}` : ''}`}>
                      {m.value}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        <DetailSparkline detail={detail} />
        {detail.sections.map((sec, si) => (
          <div key={`${sec.title || 'sec'}-${si}`}>
            {sec.title ? <div className="detail-section-title">{sec.title}</div> : null}
            {sec.rows
              .filter((r) => r.value !== undefined && r.value !== null && r.value !== '')
              .map((r, ri) => (
                <div
                  key={`${r.key}-${ri}`}
                  className={`detail-row${r.onClick ? ' detail-row-clickable' : ''}`}
                  title={r.onClick ? r.hint || 'Открыть связь' : undefined}
                  onClick={r.onClick}
                  onKeyDown={
                    r.onClick
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') r.onClick?.();
                        }
                      : undefined
                  }
                  role={r.onClick ? 'button' : undefined}
                  tabIndex={r.onClick ? 0 : undefined}
                >
                  <div className="k">{r.key}</div>
                  <div className={`v${r.color ? ` ${r.color}` : ''}`}>{r.value}</div>
                </div>
              ))}
          </div>
        ))}
      </div>
    </aside>
  );
}
