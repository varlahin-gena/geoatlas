/** Reputation admin actions from the global command palette. */
export const GA_REPUTATION_COMMAND = 'ga-reputation-command';

export type ReputationCommandDetail = { type: 'add' } | { type: 'refresh' };

export function dispatchReputationCommand(detail: ReputationCommandDetail): void {
  document.dispatchEvent(new CustomEvent(GA_REPUTATION_COMMAND, { detail }));
}

export function isReputationCommandDetail(v: unknown): v is ReputationCommandDetail {
  if (!v || typeof v !== 'object') return false;
  const t = (v as { type?: string }).type;
  return t === 'add' || t === 'refresh';
}
