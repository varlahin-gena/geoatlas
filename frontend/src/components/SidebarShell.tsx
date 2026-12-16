import type { ReactNode } from 'react';
import { useSidebarCollapsed } from './useSidebarCollapsed';

function SidebarBrand() {
  return (
    <div className="sidebar-header">
      <img className="logo" src="/logo.png" alt="" width={28} height={28} aria-hidden="true" />
      <div className="title">ГеоАтлас</div>
    </div>
  );
}

export function SidebarCollapseButton({
  onToggle,
  visualCollapsed,
}: {
  onToggle: () => void;
  /** When set (e.g. admin narrow rail), labels follow what the user sees. */
  visualCollapsed?: boolean;
}) {
  const { collapsed } = useSidebarCollapsed();
  const isCollapsed = visualCollapsed ?? collapsed;
  const label = isCollapsed ? 'Развернуть меню' : 'Свернуть меню';

  return (
    <div className="sidebar-collapse-btn">
      <button
        type="button"
        className="side-btn"
        title={label}
        aria-label={label}
        aria-expanded={!isCollapsed}
        onClick={onToggle}
      >
        <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        <span className="label">{label}</span>
      </button>
    </div>
  );
}

/** Shared aside shell: brand + scrollable body + fixed collapse footer. */
export function SidebarShell({
  children,
  footer,
}: {
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <aside className="sidebar" aria-label="Навигация">
      <SidebarBrand />
      <div className="sidebar-body">{children}</div>
      {footer}
    </aside>
  );
}
