import { useAuth } from '@/auth/AuthContext';
import { filterNav, PAGE_NAV } from '@/components/nav';
import { NavSections } from '@/components/NavSections';
import { SidebarCollapseButton, SidebarShell } from '@/components/SidebarShell';
import { useNavBadges } from '@/components/useNavBadges';

export type MapSidebarProps = {
  actions: {
    toggleSidebar: () => void;
    /** Close overlay nav after choosing a destination (narrow map). */
    closeSidebar?: () => void;
  };
};

/** Map page sidebar: destinations only — map tools live in «Вид». */
export function MapSidebar({ actions }: MapSidebarProps) {
  const { toggleSidebar, closeSidebar } = actions;
  const { isAdmin, reputationEnabled, uiAuthEnabled } = useAuth();
  const badges = useNavBadges();
  const navItems = filterNav(PAGE_NAV, {
    isAdmin,
    reputationEnabled,
    uiAuthEnabled,
  });

  return (
    <div
      id="map-nav-drawer"
      className="map-sidebar-host"
      onClick={(e) => {
        if (!closeSidebar) return;
        const t = e.target as HTMLElement | null;
        if (t?.closest('a.side-btn, a[href]')) closeSidebar();
      }}
    >
      <SidebarShell footer={<SidebarCollapseButton onToggle={toggleSidebar} />}>
        <NavSections items={navItems} badges={badges} />
      </SidebarShell>
    </div>
  );
}
