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
  formatMeasure,
  formatParseCell,
  geoField,
  normalizeParseSamples,
  parseRowStatus,
  parseRowStatusLabel,
  parseTestSentence,
  parserDisplayName,
  parserLinkId,
  PREFILL_ACK_KEY,
  PREFILL_KEY,
  presetLabel,
  readParserTestEditor,
  resultIsStale,
  sampleDescLine,
  skipIsWarn,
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
  const [undoText, setUndoText] = useState('');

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
    setText(lines.join('\n'));
    setActivePreset(key);
    setResult(null);
    setRanText(null);
    setUndoText('');
    dismissPrefill();
  }

  function clearAll() {
    const prev = text;
    setUndoText(prev.trim() ? prev : '');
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

  async function copyLine(line: string) {
    try {
      await navigator.clipboard.writeText(line);
      toast('Строка скопирована', 'success');
    } catch {
      toast('Не удалось скопировать строку', 'error');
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
              title="Ctrl+Enter"
              onClick={() => void run()}
            >
              {busy ? 'Проверяю…' : 'Проверить'}
            </button>
            <button type="button" className="btn" disabled={busy || (!text && !result)} onClick={clearAll}>
              Очистить
            </button>
            {undoText ? (
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  setText(undoText);
                  setUndoText('');
                }}
              >
                Вернуть
              </button>
            ) : null}
          </div>
        </div>

        <div className="card parser-test-card">
          <h2>Результат</h2>
          {!result ? (
            <div className="parser-test-empty">
              <p>{text.trim() ? 'Нажмите «Проверить».' : 'Нет результатов. Вставьте строки или выберите пример.'}</p>
            </div>
          ) : (
            <>
              <div className="parser-test-summary" role="status">
                <span className="parser-test-chip">
                  <strong>{fmtNumber(result.received)}</strong>
                  получено
                </span>
                <span className="parser-test-chip is-ok">
                  <strong>{fmtNumber(result.parsed)}</strong>
                  разобрано
                </span>
                <span className={`parser-test-chip${(result.skipped || 0) > 0 ? ' is-warn' : ''}`}>
                  <strong>{fmtNumber(result.skipped)}</strong>
                  пропущено
                </span>
                <span className={`parser-test-chip${(result.errors || 0) > 0 ? ' is-bad' : ''}`}>
                  <strong>{fmtNumber(result.errors)}</strong>
                  ошибок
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

  return (
    <article className={`parser-test-row is-${tone}`}>
      <header className="parser-test-row-head">
        <span className="parser-test-n">{row.n ?? index + 1}</span>
        <span className="parser-test-status">{parseRowStatusLabel(status)}</span>
        {name ? <span className="parser-test-name">{name}</span> : null}
      </header>
      <p className="parser-test-sentence">{parseTestSentence(row)}</p>
      {status !== 'parsed' && row.reason ? (
        <p className={`parser-test-reason${warn ? ' is-warn' : ''}`}>{row.reason}</p>
      ) : null}
      {status === 'parsed' ? (
        <div className="parser-test-fields">
          <Field label="Действие">
            <ActionValue raw={row.action} />
          </Field>
          <Field label="Протокол">{formatParseCell(row.proto)}</Field>
          <Field label="Устройство">{formatParseCell(row.device)}</Field>
          <Field label="Страна GeoIP источника">{geoField(row.src_country)}</Field>
          <Field label="Страна GeoIP назначения">{geoField(row.dst_country)}</Field>
          <Field label="Байты src→dst" title={sentTitle}>
            {formatMeasure(row.bytes_sent)}
          </Field>
          <Field label="Байты dst→src" title={recvTitle}>
            {formatMeasure(row.bytes_recv)}
          </Field>
          <Field label="Пакеты src→dst">{formatMeasure(row.packets_sent)}</Field>
          <Field label="Пакеты dst→src">{formatMeasure(row.packets_recv)}</Field>
        </div>
      ) : null}
      <div className="parser-test-row-actions">
        {linkId ? (
          <Link className="btn sm primary" to={`/parsers?parser=${encodeURIComponent(linkId)}`}>
            Открыть правило
          </Link>
        ) : null}
        <Link className="btn sm ghost" to="/parse-errors">
          К ошибкам
        </Link>
        <button type="button" className="btn sm" onClick={() => onCopy(row.line || '')}>
          Копировать строку
        </button>
      </div>
      <details className="parser-test-details">
        <summary>Подробности</summary>
        <div className="parser-test-fields">
          <Field label="Вендор">{formatParseCell(row.vendor)}</Field>
          <Field label="Правило">{formatParseCell(row.rule)}</Field>
          <Field label="Источник">{formatParseCell(row.src_ip)}</Field>
          <Field label="Порт источника">{formatParseCell(row.src_port)}</Field>
          <Field label="Назначение">{formatParseCell(row.dst_ip)}</Field>
          <Field label="Порт назначения">{formatParseCell(row.dst_port)}</Field>
          <Field label="Зона источника">{formatParseCell(row.src_zone)}</Field>
          <Field label="Зона назначения">{formatParseCell(row.dst_zone)}</Field>
          <Field label="Действие">
            <ActionValue raw={row.action} />
          </Field>
          <Field label="Протокол">{formatParseCell(row.proto)}</Field>
          <Field label="Устройство">{formatParseCell(row.device)}</Field>
          <Field label="Страна GeoIP источника">{geoField(row.src_country)}</Field>
          <Field label="Страна GeoIP назначения">{geoField(row.dst_country)}</Field>
          <Field label="Байты src→dst" title={sentTitle}>
            {status === 'parsed' ? formatMeasure(row.bytes_sent) : formatParseCell(row.bytes_sent)}
          </Field>
          <Field label="Байты dst→src" title={recvTitle}>
            {status === 'parsed' ? formatMeasure(row.bytes_recv) : formatParseCell(row.bytes_recv)}
          </Field>
          <Field label="Пакеты src→dst">
            {status === 'parsed' ? formatMeasure(row.packets_sent) : formatParseCell(row.packets_sent)}
          </Field>
          <Field label="Пакеты dst→src">
            {status === 'parsed' ? formatMeasure(row.packets_recv) : formatParseCell(row.packets_recv)}
          </Field>
          <Field label="Причина">{formatParseCell(row.reason)}</Field>
        </div>
        <pre className="parser-test-raw">{row.line || ''}</pre>
      </details>
    </article>
  );
}
