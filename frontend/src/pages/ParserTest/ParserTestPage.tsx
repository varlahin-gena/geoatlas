import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { fetchParseSamples, runParseTest } from '@/api/parseTest';
import { listParsers } from '@/api/parsers';
import { SettingsLayout } from '@/components/SettingsLayout';
import { useToast } from '@/components/Toast';
import { fmtNumber } from '@/lib/format';
import {
  actionPresentation,
  bytesTitle,
  DRAFT_KEY,
  errorsChipLabel,
  formatByteMeasure,
  formatMeasure,
  formatParseCell,
  geoField,
  humanizeSkipReason,
  normalizeParseSamples,
  parseRowStatus,
  parseRowStatusLabel,
  parseTestSentence,
  parserDisplayName,
  parserLinkId,
  PREFILL_ACK_KEY,
  PREFILL_KEY,
  PRESET_REPLACE_CONFIRM,
  presetLabel,
  readParserTestEditor,
  resultIsStale,
  sampleDescLine,
  skipIsWarn,
  vendorDisplayName,
  type ParseSample,
  type ParseTestRow,
} from './parserTestDisplay';
import './parserTest.css';

interface ParseTestResult {
  received?: number;
  parsed?: number;
  skipped?: number;
  errors?: number;
  truncated?: boolean;
  max_lines?: number;
  results?: ParseTestRow[];
}

type UndoSnapshot = {
  text: string;
  result: ParseTestResult | null;
  ranText: string | null;
};

function initialEditor() {
  try {
    return readParserTestEditor(window.localStorage);
  } catch {
    return { text: '', fromErrors: false, bomStripped: false };
  }
}

function Field({ label, title, children }: { label: string; title?: string; children: ReactNode }) {
  return (
    <div title={title}>
      <span className="parser-test-k">{label}</span>
      <span className="parser-test-v">{children}</span>
    </div>
  );
}

function ActionValue({ raw }: { raw?: string }) {
  const act = actionPresentation(raw);
  const showRaw = Boolean(act.raw) && act.raw.toLowerCase() !== act.label.toLowerCase();
  return (
    <span>
      {act.label}
      {showRaw ? <span className="parser-test-raw-action"> {act.raw}</span> : null}
    </span>
  );
}

export default function ParserTestPage() {
  const { toast } = useToast();
  const started = useMemo(() => initialEditor(), []);
  const [text, setText] = useState(started.text);
  const [fromParseErrors, setFromParseErrors] = useState(started.fromErrors);
  const [bomStripped, setBomStripped] = useState(started.bomStripped);
  const [samples, setSamples] = useState<Record<string, ParseSample[]>>({});
  const [samplesState, setSamplesState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [parserNames, setParserNames] = useState<Map<string, string>>(() => new Map());
  const [result, setResult] = useState<ParseTestResult | null>(null);
  const [ranText, setRanText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [undo, setUndo] = useState<UndoSnapshot | null>(null);

  const loadSamples = useCallback(() => {
    setSamplesState('loading');
    return fetchParseSamples()
      .then((data) => {
        setSamples(normalizeParseSamples(data));
        setSamplesState('ready');
      })
      .catch(() => {
        setSamplesState('error');
        toast('Не удалось загрузить примеры', 'error');
      });
  }, [toast]);

  useEffect(() => {
    document.title = 'ГеоАтлас: Тест парсеров';
    void loadSamples();
    let cancelled = false;
    listParsers()
      .then((res) => {
        if (cancelled) return;
        const map = new Map<string, string>();
        for (const item of res.parsers || []) {
          if (item.id && item.name) map.set(item.id, item.name);
        }
        setParserNames(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [loadSamples]);

  useEffect(() => {
    try {
      if (text) localStorage.setItem(DRAFT_KEY, text);
      else localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
  }, [text]);

  const sampleKeys = useMemo(() => Object.keys(samples).sort(), [samples]);
  const canRun = Boolean(text.trim()) && !busy;
  const stale = resultIsStale(ranText, text, result != null);
  const activeDesc =
    activePreset && activePreset !== '__all__' ? sampleDescLine(samples[activePreset]) : '';
  const parsedCount = result?.parsed || 0;
  const skippedCount = result?.skipped || 0;
  const errorCount = result?.errors || 0;

  function dismissPrefill() {
    setFromParseErrors(false);
    setBomStripped(false);
    try {
      localStorage.removeItem(PREFILL_KEY);
      localStorage.removeItem(PREFILL_ACK_KEY);
    } catch {
      /* ignore */
    }
  }

  function rememberUndo() {
    if (!text.trim() && !result) {
      setUndo(null);
      return;
    }
    setUndo({ text, result, ranText });
  }

  async function run() {
    const submitted = text;
    if (!submitted.trim() || busy) return;
    setBusy(true);
    try {
      const res = await runParseTest(submitted);
      const data = (await res.json().catch(() => ({}))) as ParseTestResult & { error?: string };
      if (!res.ok) {
        toast(data.error || `HTTP ${res.status}`, 'error');
        return;
      }
      setResult(data);
      setRanText(submitted);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Не удалось проверить строки', 'error');
    } finally {
      setBusy(false);
    }
  }

  function applyLines(key: string, lines: string[]) {
    const next = lines.join('\n');
    if (text.trim() && text !== next) {
      if (!window.confirm(PRESET_REPLACE_CONFIRM)) return;
      rememberUndo();
    } else {
      setUndo(null);
    }
    setText(next);
    setActivePreset(key);
    setResult(null);
    setRanText(null);
    dismissPrefill();
  }

  function clearAll() {
    const prev = text;
    if (prev.trim() || result) {
      setUndo({ text: prev, result, ranText });
    } else {
      setUndo(null);
    }
    setText('');
    setResult(null);
    setRanText(null);
    setActivePreset(null);
    dismissPrefill();
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    if (prev.trim()) toast('Текст очищен');
  }

  function restoreUndo() {
    if (!undo) return;
    setText(undo.text);
    setResult(undo.result);
    setRanText(undo.ranText);
    setUndo(null);
    setActivePreset(null);
  }

  async function copyLine(line: string) {
    try {
      await navigator.clipboard.writeText(line);
      toast('Строка скопирована', 'success');
    } catch {
      toast('Не удалось скопировать. Откройте «Подробности» и скопируйте сырую строку вручную.', 'error');
    }
  }

  function onCheckKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void run();
    }
  }

  const rows = result?.results || [];

  return (
    <SettingsLayout title="Тест парсеров" plainTitle>
      <div className="page-content-inner parser-test-inner" onKeyDown={onCheckKey}>
        <p className="page-lead parser-test-lead">
          Ничего не записывается в приём и на карту. До 200 непустых строк.
        </p>
        {fromParseErrors ? (
          <p className="parser-test-prefill" role="status">
            Строка подставлена из «Ошибок парсинга».
            {bomStripped
              ? ' Скрытый BOM (U+FEFF) в начале убран — из‑за него разбор мог ломаться.'
              : ''}
          </p>
        ) : null}

        <div className="card parser-test-card">
          <span className="parser-test-presets-label" id="parser-presets-label">
            Примеры
          </span>
          {samplesState === 'loading' ? (
            <p className="parser-test-samples-note">Загружаю примеры…</p>
          ) : null}
          {samplesState === 'error' ? (
            <p className="parser-test-samples-note" role="alert">
              Не удалось загрузить примеры.
              <button type="button" className="btn sm" onClick={() => void loadSamples()}>
                Повторить
              </button>
            </p>
          ) : null}
          <div className="parser-test-presets" role="group" aria-labelledby="parser-presets-label">
            {sampleKeys.map((key) => {
              const desc = sampleDescLine(samples[key]);
              return (
                <button
                  key={key}
                  type="button"
                  className={`btn sm${activePreset === key ? ' is-active' : ''}`}
                  aria-pressed={activePreset === key}
                  title={desc || undefined}
                  onClick={() => applyLines(key, (samples[key] || []).map((sample) => sample.line))}
                >
                  {presetLabel(key)}
                </button>
              );
            })}
            {sampleKeys.length > 1 ? (
              <button
                type="button"
                className={`btn sm ghost parser-test-presets-all${activePreset === '__all__' ? ' is-active' : ''}`}
                aria-pressed={activePreset === '__all__'}
                onClick={() =>
                  applyLines(
                    '__all__',
                    sampleKeys.flatMap((key) => (samples[key] || []).map((sample) => sample.line)),
                  )
                }
              >
                Все примеры
              </button>
            ) : null}
          </div>
          {activeDesc ? <p className="parser-test-preset-desc">{activeDesc}</p> : null}

          <div className="parser-test-field">
            <label htmlFor="parseText">Строки логов (по одной в строке)</label>
            <textarea
              id="parseText"
              rows={12}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setActivePreset(null);
              }}
              placeholder="Вставьте строки логов…"
              spellCheck={false}
            />
          </div>

          <div className="parser-test-actions">
            <button
              type="button"
              className="btn primary"
              disabled={!canRun}
              onClick={() => void run()}
            >
              {busy ? 'Проверяю…' : 'Проверить'}
            </button>
            <span className="parser-test-hotkey">Ctrl+Enter</span>
            <button type="button" className="btn" disabled={busy || (!text && !result)} onClick={clearAll}>
              Очистить
            </button>
            {undo ? (
              <button type="button" className="btn ghost" onClick={restoreUndo}>
                Вернуть
              </button>
            ) : null}
          </div>
        </div>

        <div className="card parser-test-card">
          <div className="parser-test-result-head">
            <h2>Результат</h2>
            <p className="parser-test-result-note">Сухой прогон — в приём и на карту ничего не пишется.</p>
          </div>
          {!result ? (
            <div className="parser-test-empty">
              <p>{text.trim() ? 'Нажмите «Проверить».' : 'Нет результатов. Вставьте строки или выберите пример.'}</p>
            </div>
          ) : (
            <>
              <div className={`parser-test-summary${stale ? ' is-stale' : ''}`} role="status">
                <span className="parser-test-chip">
                  <strong>{fmtNumber(result.received)}</strong>
                  получено
                </span>
                <span className={`parser-test-chip${parsedCount > 0 ? ' is-ok' : ''}`}>
                  <strong>{fmtNumber(result.parsed)}</strong>
                  разобрано
                </span>
                <span className={`parser-test-chip${skippedCount > 0 ? ' is-warn' : ''}`}>
                  <strong>{fmtNumber(result.skipped)}</strong>
                  пропущено
                </span>
                <span className={`parser-test-chip${errorCount > 0 ? ' is-bad' : ''}`}>
                  <strong>{fmtNumber(result.errors)}</strong>
                  {errorsChipLabel(errorCount)}
                </span>
                {result.truncated ? (
                  <span className="parser-test-chip is-warn">
                    Показаны первые {fmtNumber(result.max_lines)}… хвост не проверялся
                  </span>
                ) : null}
              </div>
              {stale ? (
                <p className="parser-test-stale" role="status">
                  Результат прошлого текста. Нажмите «Проверить», чтобы обновить.
                </p>
              ) : null}
              {!rows.length ? (
                <div className="parser-test-empty">
                  <p>Нет строк</p>
                </div>
              ) : (
                <div className="parser-test-rows">
                  {rows.map((row, index) => (
                    <ResultCard
                      key={`${row.n ?? index}-${index}`}
                      row={row}
                      index={index}
                      names={parserNames}
                      onCopy={copyLine}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </SettingsLayout>
  );
}

function ResultCard({
  row,
  index,
  names,
  onCopy,
}: {
  row: ParseTestRow;
  index: number;
  names: Map<string, string>;
  onCopy: (line: string) => void;
}) {
  const status = parseRowStatus(row);
  const warn = skipIsWarn(row);
  const tone = warn ? 'warn' : status;
  const name = parserDisplayName(row, names);
  const linkId = parserLinkId(row);
  const sentTitle = bytesTitle(row.bytes_sent_key);
  const recvTitle = bytesTitle(row.bytes_recv_key);
  const reasonText = humanizeSkipReason(row.reason, row, names);

  return (
    <article className={`parser-test-row is-${tone}`}>
      <header className="parser-test-row-head">
        <span className="parser-test-n">{row.n ?? index + 1}</span>
        <span className="parser-test-status">{parseRowStatusLabel(status)}</span>
        {name ? <span className="parser-test-name">{name}</span> : null}
      </header>
      <p className="parser-test-sentence">{parseTestSentence(row)}</p>
      {status !== 'parsed' && reasonText ? (
        <p className={`parser-test-reason${warn ? ' is-warn' : ''}`}>{reasonText}</p>
      ) : null}
      {status === 'parsed' ? (
        <div className="parser-test-fields">
          <Field label="Действие">
            <ActionValue raw={row.action} />
          </Field>
          <Field label="Протокол">{formatParseCell(row.proto)}</Field>
          <Field label="Устройство">{formatParseCell(row.device)}</Field>
          <Field label="Страна по адресу источника">{geoField(row.src_country)}</Field>
          <Field label="Страна по адресу назначения">{geoField(row.dst_country)}</Field>
          <Field label="Байты источник → назначение" title={sentTitle}>
            {formatByteMeasure(row.bytes_sent, row.bytes_sent_key)}
          </Field>
          <Field label="Байты назначение → источник" title={recvTitle}>
            {formatByteMeasure(row.bytes_recv, row.bytes_recv_key)}
          </Field>
          <Field label="Пакеты источник → назначение">{formatMeasure(row.packets_sent)}</Field>
          <Field label="Пакеты назначение → источник">{formatMeasure(row.packets_recv)}</Field>
        </div>
      ) : null}
      <div className="parser-test-row-actions">
        {linkId ? (
          <Link className="btn sm ghost" to={`/parsers?parser=${encodeURIComponent(linkId)}`}>
            Открыть правило
          </Link>
        ) : null}
        {status === 'error' ? (
          <Link className="btn sm ghost" to="/parse-errors">
            К ошибкам
          </Link>
        ) : null}
        <button type="button" className="btn sm" onClick={() => onCopy(row.line || '')}>
          Копировать строку
        </button>
      </div>
      <details className="parser-test-details">
        <summary>Подробности</summary>
        <div className="parser-test-fields">
          <Field label="Вендор">{vendorDisplayName(row.vendor)}</Field>
          <Field label="Правило">{formatParseCell(row.rule)}</Field>
          {reasonText ? <Field label="Причина">{reasonText}</Field> : null}
        </div>
        <pre className="parser-test-raw">{row.line || ''}</pre>
      </details>
    </article>
  );
}
