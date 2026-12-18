import { useEffect, useMemo, useRef, useState } from 'react';
import { reputationFilterActiveCount } from './mapReputation';
import type { RepFilterSide } from './mapTypes';

export function useMapReputation(groupBy: string, hitsOnly = false) {
  const [repCategories, setRepCategories] = useState<Set<string>>(() => new Set());
  const [repLists, setRepLists] = useState<Set<string>>(() => new Set());
  const [repSide, setRepSide] = useState<RepFilterSide>('any');
  const [repColorArcs, setRepColorArcs] = useState(false);
  const wasHitsOnly = useRef(false);

  useEffect(() => {
    if (hitsOnly && !wasHitsOnly.current) setRepColorArcs(true);
    wasHitsOnly.current = hitsOnly;
  }, [hitsOnly]);

  const repFilterCount = reputationFilterActiveCount(repCategories, repLists);
  const repActive = groupBy === 'ip' && (repFilterCount > 0 || hitsOnly);
  const ipMode = groupBy === 'ip';
  const repCategoryList = useMemo(() => [...repCategories].sort(), [repCategories]);
  const repListList = useMemo(() => [...repLists].sort(), [repLists]);

  return {
    repCategories,
    setRepCategories,
    repLists,
    setRepLists,
    repSide,
    setRepSide,
    repColorArcs,
    setRepColorArcs,
    repActive,
    repFilterCount,
    hitsOnly,
    ipMode,
    repCategoryList,
    repListList,
  };
}
