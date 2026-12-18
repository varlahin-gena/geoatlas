import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  fetchAnomalyEngineSettings,
  putAnomalyEngineSettings,
  type AnomalyEngineSettings,
  type AnomalyEngineSettingsView,
  type AnomalyScanStatus,
  type AnomalyThresholds,
} from '@/api/anomalies';
import { AdminLayout } from '@/components/AdminLayout';
import { ContentSkeleton } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { useDirtyNavigationGuard } from '@/hooks/useDirtyNavigationGuard';
import { COPY } from '@/lib/glossary';
import { SearchBuilder } from '@/pages/Map/SearchBuilder';
import { fmtBytes, fmtDate, fmtNumber } from '@/lib/format';
import {
  anomalyErrorRu,
  anomalyOperatorError,
  anomalySkipRu,
  clampNumber,
  engineChangeLines,
  engineDirtyParts,
  engineDirtySummaryRu,
  humanizeExclusionQuery,
  installProfileRu,
  thresholdImpactSummary,
  thresholdsForSave,
} from './anomalyEngineDisplay';
import {
  DETECTOR_THRESHOLD_GROUPS,
  type DetectorThresholdMeta,
  type ThresholdFieldMeta,
} from './anomalyThresholdMeta';
import './anomalies.css';

const DEFAULT_SETTINGS: AnomalyEngineSettings = {
  enabled: true,
  scan_interval_min: 5,
  learning_days: 3,
  suppress_hours: 24,
  include_private: false,
  new_country_min_share: 0.05,
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type EngineConfirmKind =
  | 'disable'
  | 'discard'
  | 'reset-thresholds'
  | 'close-exclusion'
  | 'leave';

function EngineConfirmModal({
  kind,
  changes,
  onClose,
  onConfirm,
}: {
  kind: EngineConfirmKind;
  changes: string[];
  onClose: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const panel = dialogRef.current;
    if (!panel) return;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const nodes = () => Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    (nodes()[0] ?? panel).focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = nodes();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, [onClose]);

  const changeText = changes.length ? changes.join('\n') : '';
  let title = '';
  let lead = '';
  let confirmLabel = 'Подтвердить';
  let cancelLabel = 'Отмена';
  let danger = false;
  if (kind === 'disable') {
    title = 'Выключить поиск аномалий?';
    lead = COPY.engineDisableConfirm;
    confirmLabel = 'Выключить в черновике';
  } else if (kind === 'discard') {
    title = 'Сбросить несохранённые правки?';
    lead = changeText || 'Изменения на странице будут сброшены.';
    cancelLabel = 'Остаться с правками';
    confirmLabel = 'Сбросить правки';
  } else if (kind === 'reset-thresholds') {
    title = 'Вернуть пороги профиля?';
    const rest = changes.filter((line) =>
      /^(Интервал|Привыкание|Повтор|Поиск|Исключение|Источники)/.test(line),
    );
    lead =
      'Вернуть только пороги чувствительности к профилю установки? Исключения и расписание не трогаем. Потребуется «Сохранить».';
    if (rest.length) {
      lead += `\n«Сохранить» также запишет:\n${rest.join('\n')}`;
    }
    confirmLabel = 'Вернуть пороги';
  } else if (kind === 'close-exclusion') {
    title = 'Закрыть конструктор?';
    lead = 'В конструкторе есть неподтверждённые условия. Закрыть без «В черновик»?';
    confirmLabel = 'Закрыть';
  } else {
    title = 'Уйти без сохранения?';
    lead = changeText ? `${changeText}\nУйти без записи?` : COPY.engineDirtyLeave;
    confirmLabel = 'Уйти';
    danger = true;
  }

  return (
    <div
      className="modal-backdrop show anomaly-engine-confirm-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal anomaly-engine-confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={titleId}>{title}</h3>
        <p className="anomaly-engine-confirm-lead">{lead}</p>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn${danger ? ' danger' : ' primary'}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function thresholdsFromView(view: AnomalyEngineSettingsView): Required<AnomalyThresholds> {
  const src = view.thresholds ?? view.threshold_defaults;
  return {
    port_scan_ports: src?.port_scan_ports ?? 50,
    port_scan_events: src?.port_scan_events ?? 100,
    horizontal_hosts: src?.horizontal_hosts ?? 40,
    horizontal_events: src?.horizontal_events ?? 80,
    surge_ratio: src?.surge_ratio ?? 5,
    surge_abs_min: src?.surge_abs_min ?? 200,
    surge_floor: src?.surge_floor ?? 20,
    new_country_min: src?.new_country_min ?? 5,
    new_country_baseline: src?.new_country_baseline ?? 10,
    new_country_min_share: src?.new_country_min_share ?? 0.05,
    rep_min_events: src?.rep_min_events ?? 3,
    byte_surge_ratio: src?.byte_surge_ratio ?? 5,
    byte_surge_abs_min: src?.byte_surge_abs_min ?? 100_000_000,
    byte_surge_floor: src?.byte_surge_floor ?? 5_000_000,
    beacon_min_hours: src?.beacon_min_hours ?? 10,
    beacon_max_avg_bytes: src?.beacon_max_avg_bytes ?? 300_000,
    beacon_min_regularity: src?.beacon_min_regularity ?? 0.55,
    lateral_hosts: src?.lateral_hosts ?? 25,
    lateral_events: src?.lateral_events ?? 50,
  };
}

function normalizeSettings(s: AnomalyEngineSettings): AnomalyEngineSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    fanout_exclude: [...(s.fanout_exclude ?? [])].map((x) => x.trim()).filter(Boolean).sort(),
    exclusions: Object.fromEntries(
      Object.entries(s.exclusions ?? {})
        .map(([k, v]) => [k, v.trim()] as const)
        .filter(([, v]) => v)
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
}

function formatScanDuration(raw?: string): string {
  if (!raw) return 'н/д';
  const m = /^([\d.]+)\s*ms$/i.exec(raw.trim());
  if (m) return `${m[1]} мс`;
  return raw;
}

function fieldPreviewValue(field: ThresholdFieldMeta, value: number): string {
  if (field.key === 'new_country_min_share') {
    const pct = value * 100;
    const text = Number.isInteger(pct) ? String(pct) : String(Math.round(pct * 10) / 10).replace('.', ',');
    return `${text}%`;
  }
  if (field.unit === 'bytes') return fmtBytes(value);
  if (field.step && field.step < 1) return String(value).replace('.', ',');
  return fmtNumber(value);
}

function detectorTitleByCode(code: string): string {
  for (const group of DETECTOR_THRESHOLD_GROUPS) {
    const hit = group.detectors.find((d) => d.code === code);
    if (hit) return hit.title;
  }
  return code;
}

function StatusPanel({
  status,
  refreshing,
  onRefresh,
}: {
  status: AnomalyScanStatus | null;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  if (!status) return null;
  const health = status.last_error
    ? 'is-error'
    : status.learning
      ? 'is-learning'
      : (status.enterprise_nets ?? 0) === 0
        ? 'is-warn'
        : 'is-ok';
  const healthLabel =
    health === 'is-error'
      ? 'ошибка'
      : health === 'is-learning'
        ? 'привыкание'
        : health === 'is-warn'
          ? 'нужны сети'
          : 'готово';

  return (
    <section className={`card card-compact anomaly-engine-status ${health}`}>
      <div className="anomaly-engine-status-head">
        <h3 className="card-title">Состояние</h3>
        <span className={`anomaly-engine-health ${health}`}>{healthLabel}</span>
        {onRefresh ? (
          <button
            type="button"
            className="btn sm"
            disabled={refreshing}
            aria-busy={refreshing}
            onClick={onRefresh}
          >
            {refreshing ? 'Обновление…' : 'Обновить'}
          </button>
        ) : null}
      </div>
      <dl className="anomaly-engine-dl">
        <div>
          <dt>Привыкание к трафику</dt>
          <dd>{status.learning ? 'идёт' : 'готово'}</dd>
        </div>
        <div>
          <dt>Сети предприятия</dt>
          <dd>{fmtNumber(status.enterprise_nets ?? 0)}</dd>
        </div>
        {(status.enterprise_nets ?? 0) === 0 ? (
          <div>
            <dt>Подсказка</dt>
            <dd className="hint">
              Отметьте сети в <Link to="/geo-ranges">базе GeoIP</Link> → «Сети предприятия», иначе
              поиск аномалий не запускается.
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Последняя успешная проверка</dt>
          <dd>{status.last_ok ? fmtDate(status.last_ok) : 'н/д'}</dd>
        </div>
        <div>
          <dt>Длительность</dt>
          <dd>{formatScanDuration(status.last_duration)}</dd>
        </div>
        <div>
          <dt>Алертов добавлено за проход</dt>
          <dd>
            {(status.last_inserted ?? 0) === 0
              ? '0 — новых нет'
              : fmtNumber(status.last_inserted ?? 0)}
          </dd>
        </div>
        {status.last_skip ? (
          <div>
            <dt>Пропуск</dt>
            <dd>{anomalySkipRu(status.last_skip)}</dd>
          </div>
        ) : null}
        {status.last_error ? (
          <div>
            <dt>Ошибка</dt>
            <dd className="sev-high">{anomalyErrorRu(status.last_error)}</dd>
          </div>
        ) : null}
      </dl>
      {status.learning ? (
        <p className="anomaly-learning-note" role="status">
          Пока идёт привыкание, «Новая страна» не ищется. «Регулярные короткие сессии» показываются
          только если внешний адрес уже отмечен. Остальное уже работает. Длительность задаётся в
          расписании ниже.
        </p>
      ) : null}
    </section>
  );
}

function ThresholdField({
  field,
  value,
  onChange,
}: {
  field: ThresholdFieldMeta;
  value: number;
  onChange: (v: number) => void;
}) {
  const hintId = useId();
  const min = field.min ?? (field.step && field.step < 1 ? 0 : 1);
  const showHint = Boolean(field.hint || field.unit === 'bytes');
  return (
    <label className="threshold-field">
      <span className="threshold-field-label">{field.label}</span>
      <input
        type="number"
        min={min}
        max={field.max}
        step={field.step ?? 1}
        value={value}
        required
        aria-label={field.label}
        aria-describedby={showHint ? hintId : undefined}
        onChange={(e) =>
          onChange(clampNumber(e.target.value, min, field.max, value, field.step))
        }
        onBlur={(e) =>
          onChange(clampNumber(e.target.value, min, field.max, value, field.step))
        }
      />
      {showHint ? (
        <span id={hintId} className="field-hint">
          {field.unit === 'bytes' ? `≈ ${fmtBytes(value)}` : null}
          {field.unit === 'bytes' && field.hint ? ' · ' : null}
          {field.hint || null}
        </span>
      ) : null}
    </label>
  );
}

function FanoutExcludeField({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <label className="anomaly-engine-field thresholds-fanout-exclude">
      Источники без обхода хостов
      <textarea
        rows={3}
        value={value.join('\n')}
        placeholder={'10.0.0.5\n192.168.1.10'}
        onChange={(e) =>
          onChange(
            e.target.value
              .split(/[\s,;]+/)
              .map((s) => s.trim())
              .filter(Boolean),
          )
        }
      />
      <span className="field-hint">
        По одному адресу. Эти адреса не считаются обходом хостов. Сканирование портов по-прежнему
        видит адреса локальной сети.
      </span>
    </label>
  );
}

function DetectorCard({
  detector,
  thresholds,
  defaults,
  exclusion,
  fanoutExclude,
  onChange,
  onEditExclusion,
  onFanoutExcludeChange,
}: {
  detector: DetectorThresholdMeta;
  thresholds: Required<AnomalyThresholds>;
  defaults: AnomalyThresholds | null;
  exclusion: string;
  fanoutExclude?: string[];
  onChange: (patch: Partial<AnomalyThresholds>) => void;
  onEditExclusion: () => void;
  onFanoutExcludeChange?: (next: string[]) => void;
}) {
  const adviceId = useId();
  const fieldsId = useId();
  const [adviceOpen, setAdviceOpen] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const isFanout = detector.code === 'lateral_fanout';
  const preview = detector.fields
    .slice(0, 3)
    .map((f) => `${f.label}: ${fieldPreviewValue(f, thresholds[f.key])}`)
    .join(', ');
  const exclusionHuman = exclusion ? humanizeExclusionQuery(exclusion) : '';
  const impact = thresholdImpactSummary(
    thresholds as unknown as Record<string, number>,
    defaults as unknown as Record<string, number> | null,
    detector.fields.map((f) => f.key),
  );

  return (
    <article
      className={`thresholds-detector${fieldsOpen ? ' is-editing' : ''}${
        isFanout ? ' is-fanout' : ''
      }${exclusion ? ' has-exclusion' : ''}`}
    >
      <header className="thresholds-detector-head">
        <div className="thresholds-detector-titles">
          <h4 className="thresholds-detector-title">{detector.title}</h4>
          <div className="thresholds-detector-meta">
            <span className="thresholds-window">{detector.window}</span>
          </div>
          {!fieldsOpen && preview ? (
            <p className="thresholds-detector-summary">{preview}</p>
          ) : null}
        </div>
        <div className="thresholds-detector-actions">
          <button
            type="button"
            className="btn sm"
            aria-expanded={fieldsOpen}
            aria-controls={fieldsId}
            onClick={() => setFieldsOpen((v) => !v)}
          >
            {fieldsOpen ? 'Свернуть' : 'Изменить'}
          </button>
          <button
            type="button"
            className="btn sm ghost thresholds-action-btn"
            aria-expanded={adviceOpen}
            aria-controls={adviceId}
            onClick={() => setAdviceOpen((v) => !v)}
          >
            {adviceOpen ? 'Скрыть справку' : 'Справка'}
          </button>
          <button
            type="button"
            className={`btn sm ghost thresholds-action-btn${exclusion ? ' has-exclusion' : ''}`}
            onClick={onEditExclusion}
            aria-label={
              exclusion
                ? `Изменить исключение для «${detector.title}»`
                : `Задать исключение для «${detector.title}»`
            }
          >
            {exclusion ? 'Исключение задано' : 'Исключение'}
          </button>
        </div>
      </header>

      {adviceOpen ? (
        <div id={adviceId} className="thresholds-detector-advice">
          <p>{detector.summary}</p>
          <p>
            <strong>Рекомендации.</strong> {detector.advice}
          </p>
          <button
            type="button"
            className="btn sm ghost"
            aria-expanded={codeOpen}
            onClick={() => setCodeOpen((v) => !v)}
          >
            {codeOpen ? 'Скрыть код проверки' : 'Код для поддержки'}
          </button>
          {codeOpen ? (
            <p className="thresholds-detector-code-line">
              <code className="thresholds-code">{detector.code}</code>
            </p>
          ) : null}
        </div>
      ) : null}

      {exclusion ? (
        <p className="thresholds-detector-summary thresholds-exclusion-summary" title={exclusion}>
          Не учитывать: {exclusionHuman || exclusion}
        </p>
      ) : null}

      {fieldsOpen ? (
        <div id={fieldsId} className="form-row thresholds-detector-fields">
          <p className="hint thresholds-impact-hint">{COPY.engineThresholdImpact}</p>
          {impact ? (
            <p className="hint thresholds-tone-hint" role="status">
              {impact}
            </p>
          ) : null}
          {detector.fields.map((field) => (
            <ThresholdField
              key={field.key}
              field={field}
              value={thresholds[field.key]}
              onChange={(v) => onChange({ [field.key]: v })}
            />
          ))}
          {isFanout && onFanoutExcludeChange ? (
            <FanoutExcludeField value={fanoutExclude ?? []} onChange={onFanoutExcludeChange} />
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function ThresholdsPanel({
  profile,
  thresholds,
  defaults,
  customized,
  exclusions,
  fanoutExclude,
  onChange,
  onRequestReset,
  onEditExclusion,
  onFanoutExcludeChange,
}: {
  profile: string;
  thresholds: Required<AnomalyThresholds>;
  defaults: AnomalyThresholds | null;
  customized: boolean;
  exclusions: Record<string, string>;
  fanoutExclude: string[];
  onChange: (next: Required<AnomalyThresholds>) => void;
  onRequestReset: () => void;
  onEditExclusion: (code: string) => void;
  onFanoutExcludeChange: (next: string[]) => void;
}) {
  const [openGroups, setOpenGroups] = useState<Set<string>>(
    () => new Set(DETECTOR_THRESHOLD_GROUPS[0] ? [DETECTOR_THRESHOLD_GROUPS[0].id] : []),
  );
  const set = (patch: Partial<AnomalyThresholds>) => onChange({ ...thresholds, ...patch });

  function toggleGroup(id: string) {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section className="card card-compact anomaly-thresholds-panel">
      <div className="anomaly-thresholds-head">
        <div>
          <h3 className="card-title">Чувствительность</h3>
          <p className="hint">
            Профиль установки: <strong>{installProfileRu(profile)}</strong>.
            {customized
              ? ' Сейчас используются переопределённые значения.'
              : ' Показаны значения по умолчанию профиля.'}{' '}
            {COPY.installProfileHint}
          </p>
        </div>
        <button type="button" className="btn sm" onClick={onRequestReset} disabled={!defaults}>
          Вернуть пороги профиля
        </button>
      </div>

      <div className="thresholds-categories">
        {DETECTOR_THRESHOLD_GROUPS.map((group) => {
          const expanded = openGroups.has(group.id);
          const panelId = `threshold-group-${group.id}`;
          return (
            <section
              key={group.id}
              id={`engine-cat-${group.id}`}
              className={`thresholds-category${expanded ? ' is-open' : ''}`}
            >
              <header className="thresholds-category-head">
                <button
                  type="button"
                  className="thresholds-category-toggle"
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  onClick={() => toggleGroup(group.id)}
                >
                  <span className="thresholds-category-title">{group.title}</span>
                  <span className="thresholds-category-count">
                    {group.detectors.length}{' '}
                    {group.detectors.length === 1 ? 'проверка' : 'проверки'}
                  </span>
                  <span className="thresholds-category-chevron" aria-hidden="true">
                    {expanded ? '▾' : '▸'}
                  </span>
                </button>
                {expanded ? (
                  <p className="thresholds-category-blurb">{group.blurb}</p>
                ) : null}
              </header>
              {expanded ? (
                <div id={panelId} className="thresholds-category-grid">
                  {group.detectors.map((detector) => (
                    <DetectorCard
                      key={detector.id}
                      detector={detector}
                      thresholds={thresholds}
                      defaults={defaults}
                      exclusion={exclusions[detector.code] ?? ''}
                      fanoutExclude={
                        detector.code === 'lateral_fanout' ? fanoutExclude : undefined
                      }
                      onChange={set}
                      onEditExclusion={() => onEditExclusion(detector.code)}
                      onFanoutExcludeChange={
                        detector.code === 'lateral_fanout' ? onFanoutExcludeChange : undefined
                      }
                    />
                  ))}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </section>
  );
}

export default function AnomalyEnginePage() {
  const { toast } = useToast();
  const [view, setView] = useState<AnomalyEngineSettingsView | null>(null);
  const [settings, setSettings] = useState<AnomalyEngineSettings>(DEFAULT_SETTINGS);
  const [thresholds, setThresholds] = useState<Required<AnomalyThresholds>>(() =>
    thresholdsFromView({}),
  );
  const [thresholdCustomized, setThresholdCustomized] = useState(false);
  const [baseline, setBaseline] = useState<{
    settings: AnomalyEngineSettings;
    thresholds: Required<AnomalyThresholds>;
    thresholdCustomized: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSlow, setSaveSlow] = useState(false);
  const [exclusionCode, setExclusionCode] = useState<string | null>(null);
  const [exclusionDraftFlash, setExclusionDraftFlash] = useState(false);
  const [builderDirty, setBuilderDirty] = useState(false);
  const [confirmKind, setConfirmKind] = useState<EngineConfirmKind | null>(null);
  const [clampNotes, setClampNotes] = useState<Record<string, string>>({});
  const confirmKindRef = useRef<EngineConfirmKind | null>(null);
  const leaveDismissedRef = useRef(false);
  confirmKindRef.current = confirmKind;
  const excludeTitleRef = useRef<HTMLHeadingElement | null>(null);
  const excludeSheetRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const saveBtnRef = useRef<HTMLButtonElement | null>(null);

  const applyView = useCallback((data: AnomalyEngineSettingsView) => {
    setView(data);
    const nextSettings = data.settings
      ? { ...DEFAULT_SETTINGS, ...data.settings }
      : { ...DEFAULT_SETTINGS };
    const nextCustomized = Boolean(data.settings?.thresholds);
    const nextThresholds = thresholdsFromView(data);
    setSettings(nextSettings);
    setThresholdCustomized(nextCustomized);
    setThresholds(nextThresholds);
    setBaseline({
      settings: nextSettings,
      thresholds: nextThresholds,
      thresholdCustomized: nextCustomized,
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAnomalyEngineSettings();
      applyView(data);
    } catch (e) {
      toast(anomalyOperatorError(e, 'Не удалось загрузить настройки аномалий'), 'error');
    } finally {
      setLoading(false);
    }
  }, [applyView, toast]);

  const refreshStatus = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await fetchAnomalyEngineSettings();
      setView((prev) =>
        prev
          ? { ...prev, status: data.status, install_profile: data.install_profile }
          : data,
      );
    } catch (e) {
      toast(anomalyOperatorError(e, 'Не удалось обновить состояние'), 'error');
    } finally {
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    document.title = 'ГеоАтлас: Движок аномалий';
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!view) return;
    const t = window.setInterval(() => {
      void refreshStatus();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [view, refreshStatus]);

  useEffect(() => {
    if (!saving) {
      setSaveSlow(false);
      return;
    }
    const t = window.setTimeout(() => setSaveSlow(true), 4000);
    return () => window.clearTimeout(t);
  }, [saving]);

  const dirty = useMemo(() => {
    if (!baseline) return false;
    const cur = normalizeSettings({
      ...settings,
      updated_at: undefined,
      thresholds: thresholdCustomized ? thresholds : null,
    });
    const base = normalizeSettings({
      ...baseline.settings,
      updated_at: undefined,
      thresholds: baseline.thresholdCustomized ? baseline.thresholds : null,
    });
    return JSON.stringify(cur) !== JSON.stringify(base);
  }, [baseline, settings, thresholds, thresholdCustomized]);

  const dirtyParts = useMemo(() => {
    if (!baseline) {
      return { engine: false, schedule: false, thresholds: false, exclusions: false };
    }
    const thresholdsDirty =
      thresholdCustomized !== baseline.thresholdCustomized ||
      (thresholdCustomized &&
        JSON.stringify(thresholdsForSave(thresholds)) !==
          JSON.stringify(thresholdsForSave(baseline.thresholds)));
    return engineDirtyParts(settings, baseline.settings, thresholdsDirty);
  }, [baseline, settings, thresholds, thresholdCustomized]);

  const dirtySummary = engineDirtySummaryRu(dirtyParts);
  const changeLines = useMemo(() => {
    if (!baseline) return [];
    return engineChangeLines(
      settings,
      baseline.settings,
      thresholds as unknown as Record<string, number>,
      baseline.thresholds as unknown as Record<string, number>,
      dirtyParts.thresholds,
    );
  }, [baseline, settings, thresholds, dirtyParts.thresholds]);
  const dirtyDetail = changeLines.length ? changeLines.join(' · ') : dirtySummary;
  const exclusionsDraft = dirtyParts.exclusions;

  const leaveGuard = useDirtyNavigationGuard(dirty, COPY.engineDirtyLeave, 'external');

  useEffect(() => {
    if (!leaveGuard.blocked) {
      leaveDismissedRef.current = false;
      return;
    }
    if (leaveDismissedRef.current) return;
    if (confirmKind !== 'leave') setConfirmKind('leave');
  }, [leaveGuard.blocked, confirmKind]);

  useEffect(() => {
    if (!exclusionCode) {
      setBuilderDirty(false);
      return;
    }
    const sheet = excludeSheetRef.current;
    const preferred = excludeTitleRef.current;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    (preferred ?? sheet)?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (confirmKindRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        requestCloseExclusion();
        return;
      }
      if (e.key !== 'Tab' || !sheet) return;
      const nodes = Array.from(sheet.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (!nodes.length) {
        e.preventDefault();
        sheet.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prev?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exclusionCode]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (confirmKindRef.current || exclusionCode || loading || saving) return;
      const t = e.target as HTMLElement | null;
      const typing =
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (dirty) formRef.current?.requestSubmit();
        return;
      }
      if (typing) return;
      if (e.key === 'Escape' && dirty) {
        e.preventDefault();
        setConfirmKind('discard');
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [exclusionCode, loading, saving, dirty]);

  function requestCloseExclusion() {
    if (builderDirty) {
      setConfirmKind('close-exclusion');
      return;
    }
    setExclusionCode(null);
  }

  const onThresholdChange = (next: Required<AnomalyThresholds>) => {
    setThresholds(next);
    setSettings((prev) => ({ ...prev, new_country_min_share: next.new_country_min_share }));
    if (!baseline) {
      setThresholdCustomized(true);
      return;
    }
    const same =
      JSON.stringify(thresholdsForSave(next)) ===
      JSON.stringify(thresholdsForSave(baseline.thresholds));
    setThresholdCustomized(!(same && !baseline.thresholdCustomized));
  };

  const onResetThresholds = () => {
    if (!view?.threshold_defaults) return;
    const defaults = thresholdsFromView({ threshold_defaults: view.threshold_defaults });
    setThresholds(defaults);
    setThresholdCustomized(false);
    setSettings((prev) => ({ ...prev, new_country_min_share: defaults.new_country_min_share }));
    toast(
      `Пороги профиля «${installProfileRu(view.install_profile)}»: нажмите «Сохранить»`,
      'success',
    );
  };

  const onDiscard = () => {
    if (!baseline) {
      void load();
      return;
    }
    setSettings(baseline.settings);
    setThresholds(baseline.thresholds);
    setThresholdCustomized(baseline.thresholdCustomized);
  };

  const onSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!dirty) return;
    setSaving(true);
    try {
      const payload: AnomalyEngineSettings = {
        ...settings,
        scan_interval_min: clampNumber(String(settings.scan_interval_min), 1, 1440, 5),
        learning_days: clampNumber(String(settings.learning_days), 1, 30, 3),
        suppress_hours: clampNumber(String(settings.suppress_hours), 1, 168, 24),
        thresholds: thresholdCustomized ? thresholdsForSave(thresholds) : null,
      };
      setSettings(payload);
      const data = await putAnomalyEngineSettings(payload);
      applyView(data);
      toast('Настройки аномалий сохранены', 'success');
    } catch (err) {
      toast(anomalyOperatorError(err, 'Не удалось сохранить настройки'), 'error');
      saveBtnRef.current?.focus();
    } finally {
      setSaving(false);
    }
  };

  function onEnabledChange(next: boolean) {
    if (!next && settings.enabled) {
      setConfirmKind('disable');
      return;
    }
    setSettings({ ...settings, enabled: next });
  }

  function onConfirmAction() {
    const kind = confirmKind;
    setConfirmKind(null);
    if (kind === 'disable') {
      setSettings((prev) => ({ ...prev, enabled: false }));
    } else if (kind === 'discard') {
      onDiscard();
    } else if (kind === 'reset-thresholds') {
      onResetThresholds();
    } else if (kind === 'close-exclusion') {
      setBuilderDirty(false);
      setExclusionCode(null);
    } else if (kind === 'leave') {
      leaveDismissedRef.current = true;
      leaveGuard.proceed();
    }
  }

  function onConfirmClose() {
    if (confirmKind === 'leave') {
      leaveDismissedRef.current = true;
      leaveGuard.reset();
    }
    setConfirmKind(null);
  }

  function commitBounded(
    key: string,
    raw: string,
    min: number,
    max: number,
    fallback: number,
    apply: (n: number) => void,
  ) {
    const next = clampNumber(raw, min, max, fallback);
    apply(next);
    const typed = Number(raw);
    setClampNotes((prev) => ({
      ...prev,
      [key]:
        raw.trim() && Number.isFinite(typed) && typed !== next
          ? `Исправлено до ${next}${max === 1440 ? ' (сутки)' : ''}`
          : '',
    }));
  }

  return (
    <AdminLayout title="Движок аномалий">
      <div className="page-intro">
        <p>
          Включение поиска, расписание и чувствительность проверок. Журнал алертов:{' '}
          <Link to="/anomalies">Аномалии</Link>. Сети предприятия — в{' '}
          <Link to="/geo-ranges">базе GeoIP</Link>. Клавиши: Ctrl+S сохранить · Escape закрывает диалог.
        </p>
      </div>

      {loading ? <ContentSkeleton label="Загрузка настроек…" /> : null}

      {!loading && !view ? (
        <p className="hint warn-banner">{COPY.engineDisabledBanner}</p>
      ) : null}

      {!loading && view ? (
        <>
          <StatusPanel
            status={view.status ?? null}
            refreshing={refreshing}
            onRefresh={() => void refreshStatus()}
          />

          <form
            ref={formRef}
            className="anomaly-engine-form"
            onSubmit={(e) => void onSave(e)}
          >
            <div className="anomaly-engine-sticky-actions">
              <label className="anomaly-engine-enable anomaly-engine-enable-sticky">
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={(e) => onEnabledChange(e.target.checked)}
                />
                Искать аномалии
              </label>
              <button
                ref={saveBtnRef}
                type="submit"
                className={`btn${dirty ? ' primary' : ''}`}
                disabled={saving || !dirty}
              >
                {saving ? 'Сохранение…' : 'Сохранить'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (dirty) setConfirmKind('discard');
                }}
                disabled={loading || saving || !dirty}
                title="Отменить несохранённые правки"
              >
                Отменить правки
              </button>
              {dirty ? (
                <span className="anomaly-engine-dirty-hint" role="status">
                  {dirtyDetail}
                </span>
              ) : null}
              {exclusionsDraft ? (
                <span className="anomaly-engine-draft-chip" role="status">
                  Черновик исключений — нажмите «Сохранить»
                </span>
              ) : null}
              {saveSlow ? (
                <span className="hint" role="status">
                  Долго нет ответа — проверьте сеть.
                </span>
              ) : null}
            </div>

            <section className="card card-compact anomaly-engine-schedule">
              <h3 className="card-title">Расписание</h3>

              <div className="form-row">
                <label className="anomaly-engine-field">
                  Как часто проверять (мин), от 1 до 1440
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    required
                    value={settings.scan_interval_min}
                    aria-describedby={clampNotes.interval ? 'engine-clamp-interval' : undefined}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (!e.target.value.trim() || !Number.isFinite(n)) return;
                      setSettings({ ...settings, scan_interval_min: n });
                    }}
                    onBlur={(e) =>
                      commitBounded('interval', e.target.value, 1, 1440, 5, (n) =>
                        setSettings((prev) => ({ ...prev, scan_interval_min: n })),
                      )
                    }
                  />
                  {clampNotes.interval ? (
                    <span id="engine-clamp-interval" className="field-hint" role="status">
                      {clampNotes.interval}
                    </span>
                  ) : null}
                </label>
                <label className="anomaly-engine-field">
                  Дней на привыкание к трафику, от 1 до 30
                  <input
                    type="number"
                    min={1}
                    max={30}
                    required
                    value={settings.learning_days}
                    aria-describedby={clampNotes.learning ? 'engine-clamp-learning' : undefined}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (!e.target.value.trim() || !Number.isFinite(n)) return;
                      setSettings({ ...settings, learning_days: n });
                    }}
                    onBlur={(e) =>
                      commitBounded('learning', e.target.value, 1, 30, 3, (n) =>
                        setSettings((prev) => ({ ...prev, learning_days: n })),
                      )
                    }
                  />
                  {clampNotes.learning ? (
                    <span id="engine-clamp-learning" className="field-hint" role="status">
                      {clampNotes.learning}
                    </span>
                  ) : null}
                </label>
                <label className="anomaly-engine-field">
                  Не повторять тот же алерт (часов), от 1 до 168
                  <input
                    type="number"
                    min={1}
                    max={168}
                    required
                    value={settings.suppress_hours}
                    aria-describedby={clampNotes.suppress ? 'engine-clamp-suppress' : undefined}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (!e.target.value.trim() || !Number.isFinite(n)) return;
                      setSettings({ ...settings, suppress_hours: n });
                    }}
                    onBlur={(e) =>
                      commitBounded('suppress', e.target.value, 1, 168, 24, (n) =>
                        setSettings((prev) => ({ ...prev, suppress_hours: n })),
                      )
                    }
                  />
                  {clampNotes.suppress ? (
                    <span id="engine-clamp-suppress" className="field-hint" role="status">
                      {clampNotes.suppress}
                    </span>
                  ) : null}
                </label>
              </div>

              {settings.updated_at ? (
                <p className="hint">Сохранено: {fmtDate(settings.updated_at)}</p>
              ) : null}
            </section>

            <ThresholdsPanel
              profile={view.install_profile ?? 'medium'}
              thresholds={thresholds}
              defaults={view.threshold_defaults ?? null}
              customized={thresholdCustomized}
              exclusions={settings.exclusions ?? {}}
              fanoutExclude={settings.fanout_exclude ?? []}
              onChange={onThresholdChange}
              onRequestReset={() => setConfirmKind('reset-thresholds')}
              onEditExclusion={setExclusionCode}
              onFanoutExcludeChange={(next) =>
                setSettings((prev) => ({ ...prev, fanout_exclude: next }))
              }
            />
          </form>
        </>
      ) : null}

      {confirmKind ? (
        <EngineConfirmModal
          kind={confirmKind}
          changes={changeLines}
          onClose={onConfirmClose}
          onConfirm={onConfirmAction}
        />
      ) : null}

      {exclusionCode ? (
        <div
          className="anomaly-exclude-backdrop"
          onMouseDown={() => requestCloseExclusion()}
        >
          <div
            ref={excludeSheetRef}
            className="anomaly-exclude-sheet search-box"
            role="dialog"
            aria-modal="true"
            aria-labelledby="anomaly-exclude-title"
            tabIndex={-1}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <header className="anomaly-exclude-sheet-head">
              <div>
                <h2
                  id="anomaly-exclude-title"
                  className="anomaly-exclude-sheet-title"
                  ref={excludeTitleRef}
                  tabIndex={-1}
                >
                  Исключение
                </h2>
                <p className="anomaly-exclude-sheet-sub">
                  {detectorTitleByCode(exclusionCode)}: такой трафик проверка не учитывает. «В
                  черновик» пишет на страницу — нужно «Сохранить».
                </p>
              </div>
              <button
                type="button"
                className="btn sm ghost"
                onClick={() => requestCloseExclusion()}
              >
                Закрыть
              </button>
            </header>
            {exclusionDraftFlash ? (
              <p className="anomaly-exclude-draft-flash" role="status">
                Добавлено в несохранённые правки — нажмите «Сохранить» на странице.
              </p>
            ) : null}
            <SearchBuilder
              open
              variant="admin"
              search={settings.exclusions?.[exclusionCode] ?? ''}
              onBuilderChange={() => setBuilderDirty(true)}
              onOpenChange={(open) => {
                if (!open) requestCloseExclusion();
              }}
              onApply={(query) => {
                const code = exclusionCode;
                setSettings((prev) => {
                  const next = { ...(prev.exclusions ?? {}) };
                  const q = query.trim();
                  if (q) next[code] = q;
                  else delete next[code];
                  return { ...prev, exclusions: next };
                });
                setBuilderDirty(false);
                setExclusionDraftFlash(true);
                window.setTimeout(() => setExclusionDraftFlash(false), 4000);
              }}
            />
          </div>
        </div>
      ) : null}
    </AdminLayout>
  );
}
