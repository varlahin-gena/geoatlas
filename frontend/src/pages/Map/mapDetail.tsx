import { useEffect, useRef } from 'react';
import type { DetailEndpoint, DetailState, SeriesPoint } from './mapTypes';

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

function DetailEndpointCard({ ep }: { ep: DetailEndpoint }) {
  const clickable = !!ep.onOpen;
  return (
    <div
      className={`detail-endpoint${clickable ? ' detail-endpoint-clickable' : ''}`}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={
        clickable
          ? (e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              ep.onOpen?.();
            }
          : undefined
      }
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                ep.onOpen?.();
              }
            }
          : undefined
      }
      title={clickable ? 'Открыть узел' : undefined}
    >
      <div className="detail-endpoint-top">
        <span className="detail-endpoint-side">{ep.label}</span>
        {ep.actions?.length ? (
          <div className="detail-endpoint-actions">
            {ep.actions.map((a) => (
              <button
                key={a.label}
                type="button"
                className="detail-endpoint-action"
                onClick={(e) => {
                  e.stopPropagation();
                  a.onClick();
                }}
              >
                {a.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="detail-endpoint-primary">{ep.primary}</div>
      {ep.meta ? <div className="detail-endpoint-meta">{ep.meta}</div> : null}
      {ep.reputation?.length
        ? ep.reputation
            .filter((r) => r.value !== undefined && r.value !== null && r.value !== '')
            .map((r, ri) => (
              <div key={`${r.key}-${ri}`} className="detail-endpoint-rep">
                <span className="k">{r.key}</span>
                <span className="v">{r.value}</span>
              </div>
            ))
        : null}
    </div>
  );
}

export function MapDetailPanel({
  detail,
  onClose,
}: {
  detail: DetailState | null;
  onClose: () => void;
}) {
  // Esc: MapPage capture stack closes detail as the topmost layer.
  const panelRef = useRef<HTMLElement>(null);
  const titleId = 'map-detail-title';

  useEffect(() => {
    if (!detail) return;
    const root = panelRef.current;
    if (!root) return;
    const focusable =
      root.querySelector<HTMLElement>('button.close-btn') ||
      root.querySelector<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])');
    focusable?.focus();
  }, [detail]);

  if (!detail) return null;

  const panelLabel =
    detail.kind === 'point' ? 'Детали узла' : detail.kind === 'country' ? 'Детали страны' : 'Детали связи';
  const heroMetrics = detail.hero?.metrics || [];
  const primaryMetrics = heroMetrics.slice(0, 3);
  const secondaryMetrics = heroMetrics.slice(3);

  return (
    <aside
      ref={panelRef}
      className="detail-panel open"
      role="dialog"
      aria-modal="false"
      aria-label={panelLabel}
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <div className="detail-header">
        <h3 id={titleId}>{detail.title || 'Детали'}</h3>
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
            {primaryMetrics.length ? (
              <div className="detail-hero-metrics">
                {primaryMetrics.map((m) => (
                  <div key={m.label} className="detail-hero-metric" title={m.hint || undefined}>
                    <span className="detail-hero-metric-label">{m.label}</span>
                    <span className={`detail-hero-metric-value${m.color ? ` ${m.color}` : ''}`}>
                      {m.value}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
            {secondaryMetrics.length ? (
              <div className="detail-hero-metrics detail-hero-metrics-secondary">
                {secondaryMetrics.map((m) => (
                  <div key={m.label} className="detail-hero-metric" title={m.hint || undefined}>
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
        {detail.chips?.length ? (
          <div className="detail-chips">
            {detail.chips.map((c) => (
              <span key={c} className="detail-chip">
                {c}
              </span>
            ))}
          </div>
        ) : null}
        {detail.endpoints?.length ? (
          <div className="detail-endpoints">
            {detail.endpoints.map((ep) => (
              <DetailEndpointCard key={ep.side} ep={ep} />
            ))}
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
