import { ROLE_ADMIN, ROLE_DASHBOARD, ROLE_OPERATOR, type AuthUser, type UserRole } from '@/api/types';

/** Canonical UI roles (matches OpenAPI AuthUser / AuthUserPublic). */
export const USER_ROLES: readonly UserRole[] = [ROLE_OPERATOR, ROLE_DASHBOARD, ROLE_ADMIN];

/** One line under the role select and above the directory. */
export const ROLE_GLOSS_RU =
  'Оператор — карта и разбор, обычная сессия. Видеостена — те же экраны, сессия не истекает. Администратор — настройка appliance.';

export const USER_ROLE_OPTIONS: ReadonlyArray<{ value: UserRole; label: string; hint: string }> = [
  { value: ROLE_OPERATOR, label: 'Оператор', hint: 'карта и разбор, обычная сессия' },
  { value: ROLE_DASHBOARD, label: 'Видеостена', hint: 'те же экраны, сессия не истекает' },
  { value: ROLE_ADMIN, label: 'Администратор', hint: 'настройка appliance' },
];

/** True only for an authenticated admin (or auth-disabled appliance mode). */
export function deriveIsAdmin(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  return !!user.authDisabled || user.role === ROLE_ADMIN;
}

/** Human-readable role label for UI. */
export function roleLabelRu(role: UserRole): string {
  return USER_ROLE_OPTIONS.find((opt) => opt.value === role)?.label ?? 'Оператор';
}

export function roleHintRu(role: UserRole): string {
  return USER_ROLE_OPTIONS.find((opt) => opt.value === role)?.hint ?? '';
}

export function deriveReputationEnabled(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  return user.reputationEnabled !== false;
}

export function deriveUiAuthEnabled(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  return !user.authDisabled;
}
