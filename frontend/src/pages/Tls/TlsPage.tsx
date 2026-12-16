import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchTlsStatus,
  postTlsReload,
  previewTls,
  putTls,
  type TlsCertInfo,
  type TlsStatus,
} from '@/api/system';
import { SettingsLayout } from '@/components/SettingsLayout';
import { ReauthModal } from '@/components/ReauthModal';
import { useToast } from '@/components/Toast';
import { copyText } from '@/lib/clipboard';
import { fmtDate } from '@/lib/format';
import {
  APPLY_CONFIRM,
  FULLCHAIN_TIP,
  RECOVERY_HINT,
  SAVE_CONFIRM,
  SAVE_DISABLED_HINT,
  UPLOAD_LEAD,
  canApplyTls,
  certSummaryLines,
  filePresenceLabel,
  healthHeadline,
  httpsModeIsOff,
  httpsModeLabel,
  httpsMissingCertWarn,
  isReauthPasswordMessage,
  openHttpsHref,
  shortFingerprint,
  tlsApiErrorRu,
} from './tlsDisplay';
import './tls.css';

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsText(file);
  });
}

export default function TlsPage() {
  const { toast } = useToast();
  const certInputRef = useRef<HTMLInputElement>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<TlsStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [certPEM, setCertPEM] = useState('');
  const [keyPEM, setKeyPEM] = useState('');
  const [certName, setCertName] = useState('');
  const [keyName, setKeyName] = useState('');
  const [preview, setPreview] = useState<TlsCertInfo | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [saveError, setSaveError] = useState('');
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyPassword, setApplyPassword] = useState('');
  const [applyError, setApplyError] = useState('');
  const [applyBusy, setApplyBusy] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [lastAction, setLastAction] = useState('');
  const [endState, setEndState] = useState<{ backupSaved: boolean; href: string } | null>(null);
  const [fpExpanded, setFpExpanded] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTlsStatus();
      setStatus(data.tls || data);
    } catch (e) {
      toast(tlsApiErrorRu(e instanceof Error ? e.message : 'Не удалось загрузить статус TLS'), 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    document.title = 'ГеоАтлас: HTTPS-сертификаты';
    void load();
  }, [load]);

  useEffect(() => {
    if (!certPEM.trim() || !keyPEM.trim()) {
      setPreview(null);
      setPreviewError('');
      return;
    }
    let cancelled = false;
    setPreviewBusy(true);
    setPreviewError('');
    void (async () => {
      try {
        const res = await previewTls({ cert_pem: certPEM.trim(), key_pem: keyPEM.trim() });
        if (cancelled) return;
        setPreview(res.cert || null);
      } catch (err) {
        if (cancelled) return;
        setPreview(null);
        setPreviewError(tlsApiErrorRu(err instanceof Error ? err.message : 'Ошибка проверки'));
      } finally {
        if (!cancelled) setPreviewBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [certPEM, keyPEM]);

  function clearPicks() {
    setCertPEM('');
    setKeyPEM('');
    setCertName('');
    setKeyName('');
    setPreview(null);
    setPreviewError('');
    setReauthPassword('');
    setSaveError('');
    if (certInputRef.current) certInputRef.current.value = '';
    if (keyInputRef.current) keyInputRef.current.value = '';
  }

  async function onPickCert(file: File | null) {
    if (!file) return;
    try {
      setCertPEM(await readFile(file));
      setCertName(file.name);
      setSaveError('');
    } catch {
      toast('Не удалось прочитать файл сертификата', 'error');
    }
  }

  async function onPickKey(file: File | null) {
    if (!file) return;
    try {
      setKeyPEM(await readFile(file));
      setKeyName(file.name);
      setSaveError('');
    } catch {
      toast('Не удалось прочитать файл ключа', 'error');
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!certPEM.trim() || !keyPEM.trim()) {
      setSaveError('Выберите fullchain.pem и privkey.pem');
      return;
    }
    if (!preview || previewError) {
      setSaveError(previewError || 'Дождитесь проверки пары');
      return;
    }
    setSaveError('');
    setSaveOpen(true);
  }

  async function confirmSave() {
    setBusy(true);
    setSaveError('');
    try {
      const res = await putTls({
        cert_pem: certPEM.trim(),
        key_pem: keyPEM.trim(),
        current_password: reauthPassword,
      });
      clearPicks();
      setSaveOpen(false);
      const href = openHttpsHref(status?.https_port);
      setEndState({ backupSaved: Boolean(res.backup_saved), href });
      setLastAction(res.reload?.message || 'Сертификаты сохранены');
      toast('Сертификаты сохранены', 'success');
      if (res.reload?.message) {
        toast(res.reload.message, res.reload.reloaded ? 'success' : 'info');
      }
      void load();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Не удалось сохранить';
      const text = tlsApiErrorRu(raw);
      if (isReauthPasswordMessage(raw)) setSaveError(text);
      else {
        setSaveError(text);
        toast(text, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  const canUpload = Boolean(status?.writable);
  const canSave =
    Boolean(canUpload && certPEM && keyPEM && preview && !previewError && !previewBusy && !busy);
  const applyAllowed = canApplyTls(status);
  const missingWarn = httpsMissingCertWarn(status);
  const httpsOff = httpsModeIsOff(status?.https_enabled);
  const health = healthHeadline(status);
  const httpsHref = openHttpsHref(status?.https_port);

  return (
    <SettingsLayout title="HTTPS-сертификаты" plainTitle>
      <div className="page-content-inner narrow">
        <p className="page-lead">
          Выберите пару PEM ниже — она запишется в <code>certs/</code> и прокси перезапустится.
          Режим HTTPS задаётся при установке; положить файлы на хост вручную тоже можно.
        </p>

        <div className="page-actions">
          <button type="button" className="btn" onClick={() => void load()} disabled={loading || busy}>
            {loading ? 'Обновление…' : 'Обновить'}
          </button>
        </div>

        {!status?.configured ? (
          <p className="tls-banner is-bad" role="status">
            Управление через веб недоступно: каталог сертификатов не подключён. Положите файлы в{' '}
            <code>certs/</code> на сервере или переустановите стек с томом сертификатов.
          </p>
        ) : null}

        {status?.configured && !status.writable ? (
          <p className="tls-banner" role="status">
            Каталог есть, но сервис не может в него писать. Выдайте права владельцу процесса (обычно
            uid 101) на <code>certs/</code> и перезапустите стек.
          </p>
        ) : null}

        {httpsOff ? (
          <p className="tls-banner" role="status">
            Сейчас только HTTP. Загрузить сертификат можно; чтобы открыть HTTPS, включите авто или
            «вкл» в конфигурации установки и перезапустите стек.
          </p>
        ) : null}

        <section
          className={`card tls-card${loading && status ? ' is-refreshing' : ''}`}
          aria-labelledby="tls-status-title"
          aria-busy={loading || undefined}
        >
          <h2 id="tls-status-title" className="card-title">
            Текущий статус
          </h2>
          {loading && !status ? (
            <p className="tls-status-note">Загрузка…</p>
          ) : (
            <>
              <p className={`tls-health is-${health.tone}`} role="status">
                {health.text}
              </p>

              {status?.cert ? (
                <div
                  className={`tls-cert-summary${
                    status.cert.days_left != null && status.cert.days_left <= 30 ? ' is-warn' : ''
                  }`}
                >
                  <div>
                    <span className="hint">Субъект</span>
                    <strong>{status.cert.subject}</strong>
                  </div>
                  <div>
                    <span className="hint">Издатель</span>
                    <strong>{status.cert.issuer}</strong>
                  </div>
                  <div>
                    <span className="hint">Действует до</span>
                    <strong>
                      {status.cert.not_after ? fmtDate(status.cert.not_after) : 'н/д'}
                      {status.cert.days_left != null ? ` (${status.cert.days_left} дн.)` : ''}
                    </strong>
                  </div>
                  <div>
                    <span className="hint">Отпечаток SHA-256</span>
                    <div className="tls-fp-row">
                      <strong className="tls-fingerprint">
                        {fpExpanded
                          ? status.cert.fingerprint_sha256 || 'н/д'
                          : shortFingerprint(status.cert.fingerprint_sha256)}
                      </strong>
                      {status.cert.fingerprint_sha256 ? (
                        <>
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => setFpExpanded((v) => !v)}
                          >
                            {fpExpanded ? 'Свернуть' : 'Показать'}
                          </button>
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => {
                              void (async () => {
                                const ok = await copyText(status.cert?.fingerprint_sha256 || '');
                                toast(
                                  ok ? 'Отпечаток скопирован' : 'Не удалось скопировать',
                                  ok ? 'success' : 'error',
                                );
                              })();
                            }}
                          >
                            Копировать
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  {status.cert.self_signed ? (
                    <p className="tls-banner tls-banner-inline">Самоподписанный сертификат</p>
                  ) : null}
                  {status.cert.sans?.length ? (
                    <p className="hint">
                      SAN: {status.cert.sans.slice(0, 8).join(', ')}
                      {status.cert.sans.length > 8 ? '…' : ''}
                    </p>
                  ) : null}
                </div>
              ) : status?.configured && !missingWarn ? (
                <p className="tls-status-note">Сертификат ещё не загружен.</p>
              ) : null}

              <div className="tls-files-row">
                <span className="hint">Файлы на диске</span>
                <span className="tls-files">
                  <span
                    className={`tls-file-chip${
                      status?.cert_present ? ' is-present' : ' is-missing'
                    }`}
                  >
                    fullchain.pem — {filePresenceLabel(Boolean(status?.cert_present))}
                  </span>
                  <span
                    className={`tls-file-chip${
                      status?.key_present ? ' is-present' : ' is-missing'
                    }`}
                  >
                    privkey.pem — {filePresenceLabel(Boolean(status?.key_present))}
                  </span>
                  {status?.backup_present ? (
                    <span className="tls-file-chip is-bak">*.bak — есть</span>
                  ) : null}
                </span>
              </div>

              <details className="tls-details">
                <summary>Подробности установки</summary>
                <dl className="tls-status-grid">
                  <div>
                    <dt>HTTPS (при установке)</dt>
                    <dd>{httpsModeLabel(status?.https_enabled)}</dd>
                  </div>
                  <div>
                    <dt>Порт https</dt>
                    <dd>{status?.https_port || '443'}</dd>
                  </div>
                  <div>
                    <dt>Редирект http→https</dt>
                    <dd>{status?.http_redirect === '0' ? 'выкл' : 'вкл'}</dd>
                  </div>
                  <div>
                    <dt>Каталог certs</dt>
                    <dd>
                      {!status?.configured
                        ? 'не подключено'
                        : status.writable
                          ? 'запись разрешена'
                          : 'только чтение / нет прав'}
                    </dd>
                  </div>
                </dl>
              </details>
            </>
          )}

          {lastAction ? (
            <p className="tls-last-action" role="status">
              Последнее действие: {lastAction}
            </p>
          ) : null}

          {endState ? (
            <div className="tls-end-state" role="status">
              <p>{RECOVERY_HINT}</p>
              {endState.backupSaved ? (
                <p>Предыдущие PEM сохранены как <code>fullchain.pem.bak</code> / <code>privkey.pem.bak</code>.</p>
              ) : null}
              {endState.href ? (
                <p>
                  <a href={endState.href} target="_blank" rel="noreferrer">
                    Открыть {endState.href}
                  </a>{' '}
                  в новой вкладке и проверить сертификат.
                </p>
              ) : null}
            </div>
          ) : null}

          {status?.configured ? (
            <div className="tls-card-actions">
              {applyAllowed ? (
                <button
                  type="button"
                  className="btn danger"
                  disabled={busy || applyBusy}
                  onClick={() => {
                    setApplyPassword('');
                    setApplyError('');
                    setApplyOpen(true);
                  }}
                >
                  Перезапустить прокси…
                </button>
              ) : (
                <button type="button" className="btn" disabled>
                  Перезапустить прокси…
                </button>
              )}
              <span className="hint">
                {applyAllowed
                  ? 'Только с диска; нужен пароль'
                  : 'Нужны оба PEM на диске'}
              </span>
              {httpsHref && status.cert_present ? (
                <a className="btn" href={httpsHref} target="_blank" rel="noreferrer">
                  Открыть HTTPS
                </a>
              ) : null}
            </div>
          ) : null}
        </section>

        {canUpload ? (
          <form
            className="card tls-card tls-upload-form"
            aria-labelledby="tls-upload-title"
            onSubmit={onSubmit}
          >
            <h2 id="tls-upload-title" className="card-title">
              Загрузить сертификат
            </h2>
            <p className="tls-upload-lead">{UPLOAD_LEAD}</p>
            <p className="hint tls-fullchain-tip">{FULLCHAIN_TIP}</p>

            <input
              ref={certInputRef}
              id="tls-cert-file"
              type="file"
              accept=".pem,.crt,.cer,.txt"
              hidden
              tabIndex={-1}
              disabled={busy}
              onChange={(e) => void onPickCert(e.target.files?.[0] || null)}
            />
            <input
              ref={keyInputRef}
              id="tls-key-file"
              type="file"
              accept=".pem,.key,.txt"
              hidden
              tabIndex={-1}
              disabled={busy}
              onChange={(e) => void onPickKey(e.target.files?.[0] || null)}
            />

            <div className="tls-pick-row">
              <div className="tls-pick">
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => certInputRef.current?.click()}
                >
                  Выбрать сертификат…
                </button>
                <span className={`tls-pick-name${certName ? ' is-ready' : ''}`} title={certName || undefined}>
                  {certName || 'fullchain.pem ещё не выбран'}
                </span>
              </div>
              <div className="tls-pick">
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => keyInputRef.current?.click()}
                >
                  Выбрать ключ…
                </button>
                <span className={`tls-pick-name${keyName ? ' is-ready' : ''}`} title={keyName || undefined}>
                  {keyName || 'privkey.pem ещё не выбран'}
                </span>
              </div>
            </div>

            {(certName || keyName) && (
              <button type="button" className="btn tls-clear-picks" disabled={busy} onClick={clearPicks}>
                Сбросить выбор
              </button>
            )}

            {previewBusy ? <p className="tls-status-note">Проверка пары…</p> : null}
            {previewError ? (
              <p className="field-error" role="alert">
                {previewError}
              </p>
            ) : null}
            {preview ? (
              <div className="tls-cert-summary tls-preview-panel">
                <p className="hint">Будет установлено</p>
                {certSummaryLines(preview).map((line) => (
                  <p key={line} className="tls-preview-line">
                    {line}
                  </p>
                ))}
              </div>
            ) : null}

            {saveError && !saveOpen ? (
              <p className="field-error" role="alert">
                {saveError}
              </p>
            ) : null}

            <div className="tls-card-actions">
              <button
                type="submit"
                className="btn primary"
                disabled={!canSave}
                title={!canSave ? SAVE_DISABLED_HINT : undefined}
              >
                {busy ? 'Сохранение…' : 'Сохранить и применить…'}
              </button>
              {!canSave && !busy ? <span className="hint">{SAVE_DISABLED_HINT}</span> : null}
            </div>
          </form>
        ) : null}
      </div>

      <ReauthModal
        open={applyOpen}
        danger
        title="Перезапустить веб-прокси?"
        message={APPLY_CONFIRM}
        confirmLabel="Перезапустить"
        busy={applyBusy}
        password={applyPassword}
        error={applyError}
        onPasswordChange={(v) => {
          setApplyPassword(v);
          setApplyError('');
        }}
        onCancel={() => {
          if (applyBusy) return;
          setApplyOpen(false);
          setApplyPassword('');
          setApplyError('');
        }}
        onConfirm={() => {
          void (async () => {
            setApplyBusy(true);
            setApplyError('');
            try {
              const res = await postTlsReload(applyPassword);
              setApplyOpen(false);
              setApplyPassword('');
              setLastAction(res.reload?.message || 'Прокси перезапущен');
              setEndState({ backupSaved: Boolean(status?.backup_present), href: httpsHref });
              toast(res.reload?.message || 'Применено', res.reload?.reloaded ? 'success' : 'info');
              void load();
            } catch (err) {
              const raw = err instanceof Error ? err.message : 'Ошибка';
              const text = tlsApiErrorRu(raw);
              if (isReauthPasswordMessage(raw)) setApplyError(text);
              else toast(text, 'error');
            } finally {
              setApplyBusy(false);
            }
          })();
        }}
      />

      <ReauthModal
        open={saveOpen}
        danger
        title="Сохранить сертификаты и перезапустить прокси?"
        message={
          preview
            ? `${SAVE_CONFIRM} ${certSummaryLines(preview).slice(0, 3).join(' · ')}`
            : SAVE_CONFIRM
        }
        confirmLabel="Сохранить и перезапустить"
        busy={busy}
        password={reauthPassword}
        error={saveError}
        onPasswordChange={(v) => {
          setReauthPassword(v);
          setSaveError('');
        }}
        onCancel={() => {
          if (busy) return;
          setSaveOpen(false);
          setSaveError('');
        }}
        onConfirm={() => {
          void confirmSave();
        }}
      />
    </SettingsLayout>
  );
}
