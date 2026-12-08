import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, fmtNumber } from '@/lib/format';
import {
  capacityHint,
  capacityTone,
  containerLabel,
  containerRunState,
  edgesAggMessageLabel,
  edgesMapSourceLabel,
  fmtBytes,
  fmtLag,
  healthStateLabel,
} from './systemFormat';
import { CONTAINERS, type EdgesAgg, type SystemStats } from './systemTypes';

export function SystemOverviewTab({
  showInstallProfile,
  stats,
  eps,
  epsMax,
  capPct,
  backendHealth,
  ingestHealth,
  ingest,
  edges,
  edgesBadge,
  edgesHint,
}: {
  showInstallProfile: boolean;
  stats: SystemStats | null;
  eps: number;
  epsMax: number;
  capPct: number;
  backendHealth: Record<string, unknown>;
  ingestHealth: Record<string, unknown>;
  ingest: Record<string, number>;
  edges?: EdgesAgg;
  edgesBadge: string;
  edgesHint: string;
}) {
  const backendMeta = [
    `потоки: ${fmtNumber(stats?.backend_info?.num_goroutine)}`,
    stats?.backend_info?.heap_alloc_mb != null
      ? `память: ${Number(stats.backend_info.heap_alloc_mb).toFixed(1)} МБ`
      : 'память: н/д',
    stats?.backend_info?.geo_index_mb != null
      ? `GeoIP: ${Number(stats.backend_info.geo_index_mb).toFixed(1)} МБ`
      : null,
    stats?.backend_info?.geo_index_ranges != null
      ? `диапазоны: ${fmtNumber(stats.backend_info.geo_index_ranges)}`
      : null,
  ]
    .filter(Boolean)
    .join('; ');

  const showBackfill = !(edges?.state === 'ready' && !edges?.days_total);

  return (
    <div className="overview-summary">
      {showInstallProfile ? (
        <section className="card card-compact">
          <h3 className="card-title">
            Профиль установки{' '}
            <span className="profile-badge">
              {String(
                stats?.install_profile?.profile_label ||
                  stats?.install_profile?.profile ||
                  'н/д',
              )}
            </span>
          </h3>
          <div className="capacity-meter">
            <div className="meter-label">
              Нагрузка к лимиту профиля (EPS):{' '}
              <span>
                {fmtNumber(Math.round(eps))} / {fmtNumber(epsMax)} EPS
              </span>
            </div>
            <div className="capacity-track">
              <div
                className={`capacity-fill ${capacityTone(capPct)}`}
                style={
                  {
                    '--capacity': String(Math.min(1.5, Math.max(0, capPct) / 100)),
                  } as CSSProperties
                }
              />
            </div>
            <div className="capacity-hint">{capacityHint(capPct)}</div>
          </div>
        </section>
      ) : null}

      <section className="overview-dense">
        <div className="overview-block">
          <h3 className="card-title">Процессы</h3>
          <div className="health-grid">
            {([
              {
                name: 'Сервер',
                health: backendHealth,
                meta: backendMeta,
              },
              {
                name: 'Приём логов',
                health: ingestHealth,
                meta: `соединения: ${fmtNumber(ingest.connections)}; лаг: ${fmtLag(ingest.lag_sec)}`,
              },
            ] as const).map((item) => {
              const h = item.health || {};
              let stateText = 'неизвестно';
              let css: 'ok' | 'warn' | 'bad' | '' = '';
              const probe = h.up ?? h.ok;
              if (!stats) {
                stateText = 'загрузка…';
              } else if (probe != null) {
                const up = Number(probe);
                stateText = healthStateLabel(up >= 1 ? 'up' : 'down');
                css = up >= 1 ? 'ok' : 'bad';
              } else if (h.state != null) {
                const st = Number(h.state);
                if (st > 0) css = 'ok';
                else if (st < 0) css = 'bad';
                stateText =
                  h.state_text != null ? healthStateLabel(String(h.state_text)) : healthStateLabel(String(h.state));
              } else if (h.state_text != null) {
                stateText = healthStateLabel(String(h.state_text));
              }
              return (
                <div key={item.name} className={`health-item ${css}`}>
                  <div className="health-head">
                    <span className="health-name">{item.name}</span>
                    <span className="health-state">{stateText}</span>
                  </div>
                  <div className="health-meta">{stats ? item.meta : 'загрузка…'}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="overview-block">
          <h3 className="card-title">Контейнеры</h3>
          <div className="container-strip">
            {CONTAINERS.map((name) => {
              const c = stats?.containers?.[name];
              const run = stats ? containerRunState(c) : 'unknown';
              const tone = run === 'up' ? 'up' : run === 'down' ? 'down' : 'unknown';
              return (
                <div key={name} className={`container-chip ${tone}`}>
                  <span className="name">{containerLabel(name)}</span>
                  <span className="metrics">
                    {!stats
                      ? 'загрузка…'
                      : run === 'unknown'
                        ? 'контейнер не измерен'
                        : `процессор ${c?.cpu_pct != null ? `${Number(c.cpu_pct).toFixed(1)}%` : 'н/д'}; память ${
                            c?.mem_bytes != null ? fmtBytes(c.mem_bytes) : 'н/д'
                          }`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="overview-block edges-card">
        <h3 className="card-title">
          Доверие к карте <span className="profile-badge">{edgesBadge}</span>
          <Link className="map-link" to="/">
            Открыть карту
          </Link>
        </h3>
        <div className="kv-grid cols-3">
          <div className="kv-row">
            <span className="k">Логи / сводки</span>
            <span className="v">
              {stats ? `${fmtNumber(edges?.raw_rows)} / ${fmtNumber(edges?.agg_rows)}` : 'загрузка…'}
            </span>
          </div>
          <div className="kv-row">
            <span className="k">Источник карты</span>
            <span className="v">{stats ? edgesMapSourceLabel(edges?.map_source) : 'загрузка…'}</span>
          </div>
          {showBackfill ? (
            <div className="kv-row">
              <span className="k">Дозаполнение</span>
              <span className="v">
                {edges?.days_total
                  ? `${fmtNumber(edges.days_done)} / ${fmtNumber(edges.days_total)}`
                  : 'н/д'}
              </span>
            </div>
          ) : null}
        </div>
        <div className="capacity-hint">
          {edgesHint}
        </div>
        <details
          className="details-toggle"
          open={edges?.state === 'running' || edges?.state === 'error'}
        >
          <summary>Подробности</summary>
          <div className="kv-grid cols-2">
            <div className="kv-row">
              <span className="k">Статус</span>
              <span className="v">{edgesAggMessageLabel(edges?.message)}</span>
            </div>
            <div className="kv-row">
              <span className="k">Карта на сводках</span>
              <span className="v">{edges?.prefer_agg ? 'да' : 'нет'}</span>
            </div>
            <div className="kv-row">
              <span className="k">Гео на сводках</span>
              <span className="v">{edges?.geo_prefer_agg ? 'да' : 'нет'}</span>
            </div>
            <div className="kv-row">
              <span className="k">Обновлено</span>
              <span className="v">{fmtDate(edges?.updated_at)}</span>
            </div>
            <div className="kv-row">
              <span className="k">Начато</span>
              <span className="v">{fmtDate(edges?.started_at)}</span>
            </div>
          </div>
        </details>
      </section>

    </div>
  );
}
