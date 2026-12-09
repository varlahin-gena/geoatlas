const KEY = 'ga.loginNotice';

export type LoginNotice = 'ended' | 'session';

export function markLoginNotice(reason: LoginNotice) {
  try {
    sessionStorage.setItem(KEY, reason);
  } catch {
    /* private mode */
  }
}

export function peekLoginNotice(): LoginNotice | null {
  try {
    const value = sessionStorage.getItem(KEY);
    return value === 'ended' || value === 'session' ? value : null;
  } catch {
    return null;
  }
}

export function clearLoginNotice() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}
