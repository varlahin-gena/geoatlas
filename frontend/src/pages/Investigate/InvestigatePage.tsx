import { useEffect } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { AdminLayout } from '@/components/AdminLayout';
import { InvestigateAlertCard } from './InvestigateAlertCard';
import { anomalyMapHref, investigateHref } from '@/pages/Anomalies/anomalyDisplay';
import './investigate.css';

export default function InvestigatePage() {
  const [params] = useSearchParams();
  const alertFp = (params.get('alert') || '').trim();

  useEffect(() => {
    document.title = 'ГеоАтлас: Разбор алерта';
  }, []);

  if (!alertFp) {
    return <Navigate to="/anomalies" replace />;
  }

  return (
    <AdminLayout title="Разбор алерта">
      <div className="page-content-inner wide">
        <p className="investigate-back">
          <Link to="/anomalies">← К списку аномалий</Link>
        </p>
        <InvestigateAlertCard
          fingerprint={alertFp}
          variant="page"
          relatedTo={(r) =>
            r.fingerprint ? investigateHref(r.fingerprint) : anomalyMapHref(r)
          }
        />
      </div>
    </AdminLayout>
  );
}
