import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AnomalyEvent } from '@/api/anomalies';
import { fetchMapEvents } from '@/api/events';
import type { MapLine } from '@/api/eventsTypes';
import { fmtNumber } from '@/lib/format';
import { COPY, TERM } from '@/lib/glossary';
import {
  anomalyEventsQuery,
  anomalyPeersHours,
  anomalyPeersPeriodQuery,
  anomalyPeersScopeLabel,
} from './anomalyDisplay';

export function AnomalyPeersPanel({
  item,
  toolbar,
  onLinesLoaded,
  initialVisible = 100,
}: {
  item: AnomalyEvent;
  toolbar?: ReactNode;
  onLinesLoaded?: (lines: MapLine[]) => void;
  /** Show this many rows first; «Показать ещё» reveals the rest (max 100 loaded). */
  initialVisible?: number;
}) {
  const q = anomalyEventsQuery(item);
  const hours = anomalyPeersHours(item);
  const periodQuery = anomalyPeersPeriodQuery(item);
  const country = (item.map?.country || '').trim() || undefined;
  const [lines, setLines] = useState<MapLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const onLinesRef = useRef(onLinesLoaded);
  onLinesRef.current = onLinesLoaded;

  useEffect(() => {
    setExpanded(false);
  }, [item.fingerprint]);

  useEffect(() => {
    if (!q) {
      setLines([]);
      onLinesRef.current?.([]);
      setError('');
      return;
    }
    const ac = new AbortController();
    setLoading(true);
    setError('');
    void fetchMapEvents({
      groupBy: 'ip',
      limit: 100,
      filter: item.map?.filter && item.map.filter !== 'all' ? item.map.filter : undefined,
      country,
      q,
      periodQuery,
      source: 'live',
      signal: ac.signal,
    })
      .then((data) => {
        const rows = [...(data.lines || [])].sort(
          (a, b) => (b.count || 0) - (a.count || 0),
        );
        const sliced = rows.slice(0, 100);
        setLines(sliced);
        onLinesRef.current?.(sliced);
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted) return;
        setLines([]);
        onLinesRef.current?.([]);
        setError(e instanceof Error ? e.message : 'Не удалось загрузить связи');
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [q, periodQuery, country, item.map?.filter, item.fingerprint]);

  if (!q) return null;

  const visible = expanded ? lines : lines.slice(0, initialVisible);
  const canExpand = lines.length > initialVisible && !expanded;

  return (
    <div className="anomaly-peers-panel">
      <div className="anomaly-peers-head">
        <strong title={TERM.peerHint}>{COPY.peersHead}</strong>
        <span className="hint anomaly-peers-scope">
          {anomalyPeersScopeLabel(item, hours)}
        </span>
        <span className="hint anomaly-peers-period" title={q ? `Запрос ${q}` : undefined}>
          Период: {periodQuery || `${hours}h`}
        </span>
        {toolbar ? <div className="anomaly-peers-toolbar">{toolbar}</div> : null}
      </div>
      {loading ? <p className="hint">{COPY.peersLoading}</p> : null}
      {error ? <p className="hint warn-banner">{error}</p> : null}
      {!loading && !error && lines.length === 0 ? (
        <p className="hint">{COPY.peersEmpty}</p>
      ) : null}
      {visible.length > 0 ? (
        <div className="table-wrap">
          <table className="anomalies-table anomaly-peers-table">
            <thead>
              <tr>
                <th scope="col">Источник</th>
                <th scope="col">Назначение</th>
                <th scope="col">Порт</th>
                <th scope="col">Действие</th>
                <th scope="col">Событий</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((line, i) => (
                <tr key={`${line.src}-${line.dst}-${line.dst_port ?? 0}-${i}`}>
                  <td className="mono">{line.src}</td>
                  <td className="mono">{line.dst}</td>
                  <td className="mono">{line.dst_port ?? 'н/д'}</td>
                  <td>{line.last_action || line.status || 'н/д'}</td>
                  <td>{fmtNumber(line.count || 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {canExpand ? (
        <button type="button" className="btn sm" onClick={() => setExpanded(true)}>
          Показать ещё ({fmtNumber(lines.length - initialVisible)})
        </button>
      ) : null}
    </div>
  );
}
