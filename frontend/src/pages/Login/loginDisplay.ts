import { isNavActive, navItemTitle, PAGE_NAV } from '@/components/nav';

/** Friendly page name for `?next=` on the session notice; null = map / unknown. */
export function nextDestinationLabel(next: string): string | null {
  const path = (next.split('?')[0] || '/').trim() || '/';
  if (path === '/') return null;
  if (path === '/profile') return 'Профиль';
  if (path.startsWith('/change-password')) return 'Смена пароля';
  // Nested triage room — do not reuse sidebar parent «Аномалии».
  if (
    path === '/investigate' ||
    path === '/investigate.html' ||
    path.startsWith('/investigate/')
  ) {
    return 'Разбор';
  }
  const hit = PAGE_NAV.find((item) => isNavActive(item, path));
  return hit ? navItemTitle(hit) : null;
}
