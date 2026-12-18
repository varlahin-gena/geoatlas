import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listMyHunts, type SavedHunt } from '@/api/hunts';
import { huntCardSubtitle, huntCardTitle } from '@/pages/Hunts/huntDisplay';

export function HuntMapBanner({ huntId }: { huntId: string }) {
  const [hunt, setHunt] = useState<SavedHunt | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listMyHunts()
      .then((data) => {
        if (cancelled) return;
        setHunt((data.hunts || []).find((item) => item.id === huntId) || null);
      })
      .catch(() => {
        if (!cancelled) setHunt(null);
      });
    return () => {
      cancelled = true;
    };
  }, [huntId]);

  const name = hunt ? huntCardTitle(hunt) : 'Охота';
  const view = hunt ? huntCardSubtitle(hunt.map) : '';

  return (
    <div className="anomaly-exit-btn" role="status">
      <div className="anomaly-active-text">
        <span className="anomaly-active-label">Охота на карте</span>
        <strong className="anomaly-active-title" title={name}>
          {name}
        </strong>
        {view ? <span className="anomaly-active-meta">{view}</span> : null}
      </div>
      <div className="anomaly-active-actions">
        <Link to="/hunts" className="btn sm">
          К списку
        </Link>
      </div>
    </div>
  );
}
