import { describe, expect, it } from 'vitest';
import {
  CONNECTOR_ID_ERROR,
  CONNECTOR_ID_RE,
  CONNECTOR_LIVE_WINDOW_MS,
  CONNECTOR_OFFLINE,
  CONNECTOR_RESTART_LABEL,
  CONNECTOR_STAGE_TOAST,
  connectorApplyFailure,
  connectorApplyView,
  connectorCapMessage,
  connectorCountLabel,
  connectorDisplayName,
  connectorErrorMessage,
  connectorErrorRu,
  connectorEventTitle,
  connectorLiveClass,
  connectorLiveKind,
  connectorLiveLabel,
  connectorProtocolsLabel,
  connectorRevertPlan,
  connectorSummaryText,
  parseConnectorAppliedState,
  suggestConnectorId,
  suggestConnectorPort,
  type ConnectorDraft,
} from './connectorDisplay';

const base = (over: Partial<ConnectorDraft> = {}): ConnectorDraft => ({
  id: 'fw-a',
  name: 'МСЭ',
  port: 5514,
  protocols: 'udp',
  enabled: true,
  builtin: false,
  ...over,
});

describe('connectorDisplay', () => {
  it('maps live kind from applied enabled + last event', () => {
    const now = 1_700_000_000_000;
    expect(connectorLiveKind(false, new Date(now).toISOString(), now)).toBe('off');
    expect(connectorLiveKind(true, undefined, now)).toBe('idle');
    expect(connectorLiveKind(true, new Date(now - 60_000).toISOString(), now)).toBe('on');
    expect(
      connectorLiveKind(true, new Date(now - CONNECTOR_LIVE_WINDOW_MS - 1).toISOString(), now),
    ).toBe('idle');
  });

  it('shows RU name for the English builtin Default syslog', () => {
    expect(connectorDisplayName({ id: 'default', name: 'Default syslog', builtin: true })).toBe(
      'Syslog по умолчанию',
    );
    expect(connectorDisplayName({ id: 'fw-a', name: 'МСЭ', builtin: false })).toBe('МСЭ');
    expect(CONNECTOR_RESTART_LABEL).toMatch(/порт/i);
    expect(CONNECTOR_STAGE_TOAST).not.toMatch(/документ/i);
  });

  it('suggests a free id and next free port', () => {
    expect(suggestConnectorId('МСЭ офис', [])).toMatch(CONNECTOR_ID_RE);
    expect(suggestConnectorId('fw-a', ['fw-a'])).toBe('fw-a-2');
    expect(suggestConnectorPort([5514], 5514, 5516)).toBe('5515');
    expect(suggestConnectorPort([5514, 5515, 5516], 5514, 5516)).toBe('');
  });

  it('labels health with a left-border class, not a solid status button', () => {
    expect(connectorLiveLabel('on')).toBe('Есть события');
    expect(connectorLiveLabel('idle')).toBe('Нет событий 5 мин');
    expect(connectorLiveLabel('off')).toBe('Приём выключен');
    expect(connectorLiveClass('on')).toBe('is-on');
    expect(connectorLiveClass('idle')).toBe('is-idle');
    expect(connectorLiveClass('off')).toBe('is-off');
    expect(connectorLiveClass('on')).not.toContain('status-on');
    expect(connectorEventTitle('on', '08.12.2026, 12:00')).toContain('Последнее событие');
    expect(connectorEventTitle('off')).not.toMatch(/клик/i);
    expect(connectorProtocolsLabel('both')).toBe('UDP+TCP');
    expect(connectorProtocolsLabel('udp')).toBe('UDP');
    expect(connectorProtocolsLabel('tcp')).toBe('TCP');
  });

  it('builds the summary from the count, in two sentences, with the limit once', () => {
    expect(connectorCountLabel(1)).toBe('1 коннектор');
    expect(connectorCountLabel(2)).toBe('2 коннектора');
    expect(connectorCountLabel(5)).toBe('5 коннекторов');
    expect(connectorCountLabel(21)).toBe('21 коннектор');
    const few = connectorSummaryText(2, 8, 5514, 5520);
    expect(few).toBe('2 коннектора. Лимит 8, дополнительные порты 5514…5520.');
    expect(few.match(/лимит/gi)).toHaveLength(1);
    expect(connectorSummaryText(1, 1)).toBe('1 коннектор. Лимит 1: доступен только порт 514.');
    expect(connectorSummaryText(0, 8, 5514, 5520).startsWith('0 коннекторов.')).toBe(true);
  });

  it('states the cap from the max', () => {
    expect(connectorCapMessage(1)).toBe(
      'Достигнут лимит 1 коннектор. Удалите один или расширьте диапазон портов.',
    );
    expect(connectorCapMessage(8)).toContain('8 коннекторов');
  });

  it('checks the ID pattern and maps known API errors to a fix', () => {
    expect(CONNECTOR_ID_RE.test('fw-a')).toBe(true);
    expect(CONNECTOR_ID_RE.test('Fw')).toBe(false);
    expect(CONNECTOR_ID_RE.test('1abc')).toBe(false);
    expect(connectorErrorRu('connector id already exists')).toMatch(/ID уже есть/);
    expect(connectorErrorRu('port already used by another connector: 5514 used by fw-a')).toMatch(
      /порт уже занят/i,
    );
    expect(connectorErrorRu('port outside published range')).toMatch(/диапазон/);
    expect(connectorErrorRu('invalid connector: id must match ^[a-z]')).toBe(CONNECTOR_ID_ERROR);
    expect(connectorErrorRu('builtin connector cannot be deleted')).toMatch(/нельзя/);
    expect(connectorErrorRu('connector limit reached')).toMatch(/лимит/i);
    expect(connectorErrorRu('reloader not configured')).toMatch(/syslog-ng/);
    expect(connectorErrorRu('permission denied')).toMatch(/прав/);
  });

  it('maps fetch and TypeError to the offline sentence', () => {
    expect(connectorErrorMessage(new TypeError('Failed to fetch'), 'Ошибка')).toBe(CONNECTOR_OFFLINE);
    expect(connectorErrorMessage(new Error('timeout'), 'Ошибка')).toBe(CONNECTOR_OFFLINE);
    const timedOut = new Error('The operation was aborted due to timeout');
    timedOut.name = 'TimeoutError';
    expect(connectorErrorMessage(timedOut, 'Ошибка')).toBe(CONNECTOR_OFFLINE);
    expect(connectorErrorRu('Load failed')).toBe(CONNECTOR_OFFLINE);
  });

  it('keeps three apply outcomes', () => {
    expect(
      connectorApplyView({ ok: true, apply: { ok: true, reloaded: true } }),
    ).toMatchObject({
      tone: 'success',
      clearDirty: true,
      message: 'Конфиг применён, приём слушает порты.',
    });
    const blocked = connectorApplyView({
      ok: false,
      apply: { ok: false, reloaded: false, reload_error: 'reloader not configured' },
    });
    expect(blocked.clearDirty).toBe(false);
    expect(blocked.reloadBlocked).toBe(true);
    expect(blocked.message).toMatch(/не перезагружен/);
    expect(blocked.message).toMatch(/syslog-ng/);
    const failed = connectorApplyFailure(new Error('connectors apply failed: permission denied'));
    expect(failed.clearDirty).toBe(false);
    expect(failed.message).toMatch(/Не удалось/);
    expect(failed.message).toMatch(/прав/);
  });

  it('plans a revert to the last applied rows and ignores junk storage', () => {
    const plan = connectorRevertPlan(
      [base({ enabled: false, name: 'Старое' })],
      [base(), base({ id: 'fw-b', port: 5515 })],
    );
    expect(plan).toEqual([
      { op: 'delete', id: 'fw-b' },
      {
        op: 'patch',
        id: 'fw-a',
        patch: { name: 'Старое', enabled: false },
      },
    ]);
    expect(parseConnectorAppliedState('nope')).toBeNull();
    expect(parseConnectorAppliedState(JSON.stringify({ dirty: true, rows: [base()] }))?.dirty).toBe(
      true,
    );
  });
});
