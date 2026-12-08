import { useEffect, useId, useRef } from 'react';
import { InvestigateAlertCard } from '@/pages/Investigate/InvestigateAlertCard';
import '@/pages/Investigate/investigate.css';
import './anomaly.css';

type Props = {
  fingerprint: string;
  onClose: () => void;
};

/** Map-side alert triage card (direction A): map stays visible behind. */
export function AnomalyInvestigateDrawer({ fingerprint, onClose }: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    panelRef.current?.querySelector<HTMLElement>('button, a')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [fingerprint, onClose]);

  return (
    <aside
      ref={panelRef}
      className="anomaly-investigate-drawer"
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
    >
      <div className="anomaly-investigate-drawer-head">
        <strong id={titleId}>Разбор алерта</strong>
        <button
          type="button"
          className="btn sm"
          onClick={onClose}
          aria-label="Закрыть разбор и вернуться к прямому эфиру"
          title="Esc"
        >
          Закрыть панель
        </button>
      </div>
      <div className="anomaly-investigate-drawer-body">
        <InvestigateAlertCard fingerprint={fingerprint} variant="dock" />
      </div>
    </aside>
  );
}
