import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import {
  isNavActive,
  NAV_SECTION_ICONS,
  navBadgeTone,
  navItemTitle,
  sectionAllItems,
  sectionBadgeTitle,
  sectionBadgeTone,
  sectionBadgeTotal,
  splitNavItems,
  subgroupBadgeTone,
  subgroupRollupBadge,
  type NavGroupSection,
  type NavItem,
  type NavSubgroup,
} from './nav';
import { NavIcon, NAV_ICONS } from './navIcons';
import { useSidebarCollapsed } from './useSidebarCollapsed';
import { ANOMALY_NAV_QUEUE_LABEL, type NavBadges } from './useNavBadges';

const SUBGROUP_LS_PREFIX = 'ga.nav.subgroup.';

function readSubgroupOpen(id: string): boolean | null {
  try {
    const raw = localStorage.getItem(`${SUBGROUP_LS_PREFIX}${id}`);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch {
    /* private mode */
  }
  return null;
}

function writeSubgroupOpen(id: string, open: boolean): void {
  try {
    localStorage.setItem(`${SUBGROUP_LS_PREFIX}${id}`, open ? '1' : '0');
  } catch {
    /* private mode */
  }
}

function NavLinkItem({
  item,
  active,
  badge,
  badges,
  nested,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  badge?: string | null;
  badges?: NavBadges;
  nested?: boolean;
  onNavigate?: () => void;
}) {
  const className = `side-btn${active ? ' active' : ''}${nested ? ' nav-nested-link' : ''}`;
  const name = navItemTitle(item);
  const title =
    item.href === '/anomalies' && badge
      ? `${name}: ${badge} ${ANOMALY_NAV_QUEUE_LABEL}`
      : badge
        ? `${name} (${badge})`
        : name;
  const content = (
    <>
      <NavIcon kind={NAV_ICONS[item.href] || 'map'} />
      <span className="label">{item.label}</span>
      {badge ? (
        <span className={`side-btn-badge is-${navBadgeTone(item.href, badges)}`}>{badge}</span>
      ) : null}
    </>
  );

  if (item.external) {
    return (
      <a
        href={item.href}
        className={className}
        title={title}
        aria-label={title}
        onClick={() => onNavigate?.()}
      >
        {content}
      </a>
    );
  }

  return (
    <Link
      to={item.href}
      className={className}
      aria-current={active ? 'page' : undefined}
      aria-label={title}
      title={title}
      onClick={() => onNavigate?.()}
    >
      {content}
    </Link>
  );
}

function SectionFlyout({
  section,
  badges,
  pathname,
  onClose,
  anchorRef,
}: {
  section: NavGroupSection;
  badges: NavBadges;
  pathname: string;
  onClose: () => void;
  anchorRef: RefObject<HTMLButtonElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const items = useMemo(() => sectionAllItems(section), [section]);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const panel = ref.current;
    if (!anchor || !panel) return;

    const place = () => {
      const a = anchor.getBoundingClientRect();
      const h = panel.offsetHeight;
      const gap = 8;
      let top = a.top;
      if (top + h > window.innerHeight - 8) {
        top = Math.max(8, window.innerHeight - h - 8);
      }
      setPos({ top, left: a.right + gap });
    };

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchorRef]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (ref.current?.contains(t)) return;
      if (anchorRef.current?.contains(t)) return;
      onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, anchorRef]);

  return createPortal(
    <div
      className="nav-flyout nav-flyout-portal"
      ref={ref}
      role="menu"
      aria-label={section.label}
      style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden' }}
    >
      <div className="nav-flyout-title">{section.label}</div>
      {items.map((item) => (
        <NavLinkItem
          key={item.href}
          item={item}
          active={isNavActive(item, pathname)}
          badge={badges[item.href]}
          badges={badges}
          nested
          onNavigate={onClose}
        />
      ))}
    </div>,
    document.body,
  );
}

function NavSubgroupBlock({
  subgroup,
  badges,
  pathname,
}: {
  subgroup: NavSubgroup;
  badges: NavBadges;
  pathname: string;
}) {
  // Active route forces open; badges do not. First visit → closed unless on that route.
  const routeOpen = useMemo(
    () => subgroup.items.some((item) => isNavActive(item, pathname)),
    [subgroup, pathname],
  );

  const [storedOpen, setStoredOpen] = useState(() => readSubgroupOpen(subgroup.id) ?? false);
  const open = routeOpen || storedOpen;

  return (
    <details
      className="nav-subgroup"
      open={open}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        if (routeOpen && !next) {
          e.currentTarget.open = true;
          return;
        }
        // Route auto-open must not stick in LS — otherwise Карта inherits a bloated nav.
        if (routeOpen) return;
        setStoredOpen(next);
        writeSubgroupOpen(subgroup.id, next);
      }}
    >
      <summary className="nav-subgroup-summary">
        <svg className="nav-subgroup-caret" viewBox="0 0 256 256" aria-hidden="true">
          <path
            fill="currentColor"
            d="M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z"
          />
        </svg>
        <span className="nav-subgroup-label">{subgroup.label}</span>
        {(() => {
          const badge = subgroupRollupBadge(subgroup, badges);
          if (!badge) return null;
          return (
            <span className={`side-btn-badge is-${subgroupBadgeTone(subgroup, badges)}`}>
              {badge}
            </span>
          );
        })()}
      </summary>
      <div className="nav-subgroup-body">
        {subgroup.items.map((item) => (
          <NavLinkItem
            key={item.href}
            item={item}
            active={isNavActive(item, pathname)}
            badge={badges[item.href]}
            badges={badges}
            nested
          />
        ))}
      </div>
    </details>
  );
}

function NavSectionBlock({
  section,
  badges,
  pathname,
  sectionClassName,
  collapsed,
}: {
  section: NavGroupSection;
  badges: NavBadges;
  pathname: string;
  sectionClassName: string;
  collapsed: boolean;
}) {
  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const allItems = useMemo(() => sectionAllItems(section), [section]);
  const badge = sectionBadgeTotal(section, badges);
  const badgeTone = sectionBadgeTone(section, badges);
  const hasActive = useMemo(
    () => allItems.some((item) => isNavActive(item, pathname)),
    [allItems, pathname],
  );
  const iconKind = NAV_SECTION_ICONS[section.id] || 'settings';

  const ops = section.subgroups.find((g) => g.id === 'ops');
  const restSubgroups = section.subgroups.filter((g) => g.id !== 'ops');

  useEffect(() => {
    if (!collapsed) setFlyoutOpen(false);
  }, [collapsed]);

  if (collapsed) {
    const title = sectionBadgeTitle(section, badges);
    return (
      <div className={`${sectionClassName} nav-section-collapsed`}>
        <button
          ref={triggerRef}
          type="button"
          className={`side-btn nav-section-trigger${hasActive ? ' active' : ''}${flyoutOpen ? ' open' : ''}`}
          aria-expanded={flyoutOpen}
          aria-haspopup="menu"
          aria-label={title}
          title={title}
          onClick={() => setFlyoutOpen((v) => !v)}
        >
          <NavIcon kind={iconKind} />
          {badge ? <span className={`side-btn-badge is-${badgeTone}`}>{badge}</span> : null}
        </button>
        {flyoutOpen ? (
          <SectionFlyout
            section={section}
            badges={badges}
            pathname={pathname}
            onClose={() => setFlyoutOpen(false)}
            anchorRef={triggerRef}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className={sectionClassName}>
      <div className="sidebar-section-title">{section.label}</div>
      {section.items.map((item) => (
        <NavLinkItem
          key={item.href}
          item={item}
          active={isNavActive(item, pathname)}
          badge={badges[item.href]}
          badges={badges}
        />
      ))}
      {ops ? <NavSubgroupBlock subgroup={ops} badges={badges} pathname={pathname} /> : null}
      {restSubgroups.map((subgroup) => (
        <NavSubgroupBlock
          key={subgroup.id}
          subgroup={subgroup}
          badges={badges}
          pathname={pathname}
        />
      ))}
    </div>
  );
}

export function NavSections({
  items,
  badges = {},
  sectionClassName = 'sidebar-section',
  middle,
  collapsed: collapsedOverride,
}: {
  items: NavItem[];
  badges?: NavBadges;
  sectionClassName?: string;
  /** Optional block between top nav and bottom sections (map tools on /). */
  middle?: ReactNode;
  /** When set, overrides the stored collapse flag (narrow admin rail). */
  collapsed?: boolean;
}) {
  const location = useLocation();
  const { collapsed: storedCollapsed } = useSidebarCollapsed();
  const collapsed = collapsedOverride ?? storedCollapsed;
  const { workspace, sections } = splitNavItems(items);

  if (!workspace.length && !sections.length && !middle) return null;

  const sectionBlocks = sections.map((section) => (
    <NavSectionBlock
      key={section.id}
      section={section}
      badges={badges}
      pathname={location.pathname}
      sectionClassName={sectionClassName}
      collapsed={collapsed}
    />
  ));

  return (
    <>
      {workspace.length > 0 ? (
        <div className={sectionClassName}>
          {workspace.map((item) => (
            <NavLinkItem
              key={item.href}
              item={item}
              active={isNavActive(item, location.pathname)}
              badge={badges[item.href]}
              badges={badges}
            />
          ))}
        </div>
      ) : null}

      {middle ? (
        <div className="sidebar-tools">
          {middle}
          {sectionBlocks}
        </div>
      ) : (
        <>{sectionBlocks}</>
      )}
    </>
  );
}
