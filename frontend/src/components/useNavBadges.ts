import { useState } from 'react';
import { fetchGeoMissing } from '@/api/geo';
import { fetchAnomalies } from '@/api/anomalies';
import { listParseErrors } from '@/api/parseErrors';
import { isAbortError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { usePolling } from '@/lib/usePolling';
import { buildPeriodQuery } from '@/pages/Map/mapConstants';
import { anomalyPeriodSinceIso } from '@/pages/Anomalies/anomalyPeriods';
import { ANOMALY_NAV_TONE_KEY, formatNavBadge } from './nav';

/** Open alerts the journal can still show. The day summary stays on the map. */
export const ANOMALY_NAV_QUEUE_LABEL = 'за 7 дней';

export type NavBadges = Partial<Record<string, string>>;

const POLL_MS = 60_000;
const PARSE_LIMIT = 100;
const GEO_LIMIT = 100;

/**
 * Lightweight queue badges for admin nav (parse errors + geo-missing).
 * Counts are capped by fetch limit and shown as "99+" when saturated.
 */
export function useNavBadges(): NavBadges {
  const { isAdmin, user } = useAuth();
  const [badges, setBadges] = useState<NavBadges>({});

  usePolling(
    async (signal) => {
      if (!user) {
        setBadges({});
        return;
      }
      try {
        const periodQs = buildPeriodQuery('12h', '', '').replace(/^&/, '');
        const requests: Promise<unknown>[] = [
          fetchAnomalies({ since: anomalyPeriodSinceIso('7d'), limit: 1 }, { signal }),
        ];
        if (isAdmin) {
          requests.push(
            listParseErrors({ limit: PARSE_LIMIT }),
            fetchGeoMissing(`${periodQs}&limit=${GEO_LIMIT}`),
          );
        }
        const results = await Promise.all(requests);
        if (signal.aborted) return;

        const anomalyRes = results[0] as Awaited<ReturnType<typeof fetchAnomalies>>;
        const next: NavBadges = {};
        const anomalyBadge = formatNavBadge(anomalyRes.summary?.total || 0, 99);
        if (anomalyBadge) {
          next['/anomalies'] = anomalyBadge;
          next[ANOMALY_NAV_TONE_KEY] = (anomalyRes.summary?.high || 0) > 0 ? 'danger' : 'warn';
        }

        if (isAdmin) {
          const parseRes = results[1] as Awaited<ReturnType<typeof listParseErrors>>;
          const geoRes = results[2] as Awaited<ReturnType<typeof fetchGeoMissing>>;
          const parseCount = (parseRes.errors || []).length;
          const geoCount = Number(geoRes.summary?.unique_ips ?? geoRes.items?.length ?? 0);
          const parseBadge = formatNavBadge(parseCount, PARSE_LIMIT - 1);
          if (parseBadge) next['/parse-errors'] = parseBadge;
          const geoBadge = formatNavBadge(geoCount, GEO_LIMIT - 1);
          if (geoBadge) next['/geo-missing'] = geoBadge;
        }
        setBadges(next);
      } catch (e) {
        if (isAbortError(e) || signal.aborted) return;
        /* keep last known badges on transient errors */
      }
    },
    POLL_MS,
    Boolean(user),
  );

  return badges;
}
