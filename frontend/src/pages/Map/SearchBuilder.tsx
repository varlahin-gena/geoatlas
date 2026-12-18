import { useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/api/client';
import {
  createSearchTemplate,
  deleteSearchTemplate,
  listSearchTemplates,
  type SearchTemplate as Template,
} from '@/api/searchTemplates';
import { useAuth } from '@/auth/AuthContext';
import { EmptyState } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import type { SearchField, SearchOp } from '@/lib/search';
import { SEARCH_OP_DEFS } from '@/lib/search';
import {
  createDefaultBuilderGroup,
  createDefaultBuilderRow,
  fieldLabel,
  opLabel,
  SEARCH_BUILDER_FIELD_GROUPS,
  SEARCH_EXAMPLE_CHIPS,
  serializeSearchBuilderRows,
  type BuilderRow,
} from '@/lib/searchBuilder';
import './searchBuilder.css';

function FieldSelect({
  value,
  onChange,
}: {
  value: SearchField;
  onChange: (field: SearchField) => void;
}) {
  return (
    <select
      className="search-builder-field"
      value={value}
      aria-label="Поле"
      onChange={(e) => onChange(e.target.value as SearchField)}
    >
      {SEARCH_BUILDER_FIELD_GROUPS.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.fields.map((f) => (
            <option key={f} value={f}>
              {fieldLabel(f)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function OpSelect({
  value,
  onChange,
  variant,
}: {
  value: SearchOp;
  onChange: (op: SearchOp) => void;
  variant: 'map' | 'admin';
}) {
  return (
    <select
      className="search-builder-op"
      value={value}
      aria-label="Оператор"
      onChange={(e) => onChange(e.target.value as SearchOp)}
    >
      {(Object.keys(SEARCH_OP_DEFS) as SearchOp[]).map((op) => (
        <option
          key={op}
          value={op}
          title={op === 'insubnet' || op === 'not_insubnet' ? 'Например 10.0.0.0/8' : undefined}
        >
          {variant === 'admin' && op === 'insubnet'
            ? 'в подсети'
            : variant === 'admin' && op === 'not_insubnet'
              ? 'не в подсети'
              : opLabel(op)}
        </option>
      ))}
    </select>
  );
}

type Tab = 'builder' | 'mine' | 'all';

export function SearchBuilder({
  open,
  onOpenChange,
  search,
  onApply,
  variant = 'map',
  applyLabel,
  closeOnApply,
  onBuilderChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  search: string;
  onApply: (query: string) => void;
  /** `admin` — без вкладок шаблонов и map-примеров (исключения движка). */
  variant?: 'map' | 'admin';
  applyLabel?: string;
  /** Default: true on map, false on admin (draft until page Save). */
  closeOnApply?: boolean;
  onBuilderChange?: () => void;
}) {
  const { isAdmin } = useAuth();
  const { toast } = useToast();
  const panelRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('builder');
  const [rows, setRows] = useState<BuilderRow[]>([createDefaultBuilderRow()]);
  const [mine, setMine] = useState<Template[]>([]);
  const [all, setAll] = useState<Template[]>([]);
  const slim = variant === 'admin';
  const applyText = applyLabel ?? (slim ? 'В черновик' : 'Применить');
  const shouldCloseOnApply = closeOnApply ?? !slim;

  useEffect(() => {
    if (!open || slim) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (panelRef.current?.contains(t)) return;
      const box = panelRef.current?.closest('.search-box');
      if (box?.contains(t)) return;
      onOpenChange(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open, onOpenChange, slim]);

  useEffect(() => {
    if (!open || slim || (tab !== 'mine' && tab !== 'all')) return;
    const controller = new AbortController();
    void loadTemplates(tab, controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab]);

  async function loadTemplates(which: 'mine' | 'all', signal?: AbortSignal) {
    try {
      if (which === 'mine') {
        const data = await listSearchTemplates(undefined, { signal });
        if (signal?.aborted) return;
        setMine(data.templates || []);
      } else {
        const data = await listSearchTemplates('all', { signal });
        if (signal?.aborted) return;
        setAll(data.templates || []);
      }
    } catch (e) {
      if (isAbortError(e)) return;
      toast(e instanceof Error ? e.message : 'Не удалось загрузить шаблоны', 'error');
    }
  }

  function applyRows(next = rows) {
    const q = serializeSearchBuilderRows(next);
    onApply(q);
    if (shouldCloseOnApply) onOpenChange(false);
  }

  function updateRow(idx: number, patch: Partial<BuilderRow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? ({ ...r, ...patch } as BuilderRow) : r)));
    onBuilderChange?.();
  }

  return (
    <div
      ref={panelRef}
      className={`search-builder-panel${open ? ' open' : ''}`}
      id="searchBuilderPanel"
    >
      {!slim ? (
        <div className="search-builder-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'builder'}
            className={`search-builder-tab${tab === 'builder' ? ' active' : ''}`}
            onClick={() => setTab('builder')}
          >
            Конструктор
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mine'}
            className={`search-builder-tab${tab === 'mine' ? ' active' : ''}`}
            onClick={() => setTab('mine')}
          >
            Мои запросы
          </button>
          {isAdmin ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'all'}
              className={`search-builder-tab${tab === 'all' ? ' active' : ''}`}
              onClick={() => setTab('all')}
            >
              Все шаблоны
            </button>
          ) : null}
        </div>
      ) : null}

      {tab === 'builder' || slim ? (
        <div className="search-builder-tab-panel">
          <div className="search-builder-head">
            <div className="search-builder-title">
              {slim ? 'Условие исключения' : 'Конструктор запроса'}
            </div>
            <div className="search-builder-actions">
              <button type="button" className="primary" onClick={() => applyRows()}>
                {applyText}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRows((r) => [...r, createDefaultBuilderRow()]);
                  onBuilderChange?.();
                }}
              >
                Условие
              </button>
              <button
                type="button"
                onClick={() => {
                  setRows((r) => [...r, createDefaultBuilderGroup()]);
                  onBuilderChange?.();
                }}
              >
                Группа
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setRows([createDefaultBuilderRow()]);
                  onApply('');
                  onBuilderChange?.();
                }}
              >
                Сбросить
              </button>
            </div>
          </div>
          {!slim ? (
            <>
              <div className="search-builder-chips" aria-label="Примеры запросов">
                {SEARCH_EXAMPLE_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    className="search-example-chip"
                    onClick={() => {
                      onApply(chip.query);
                      if (shouldCloseOnApply) onOpenChange(false);
                    }}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <div className="search-builder-hint">
                Примеры: src_ip insubnet (10.0.0.0/8) · action=allow · device:fw1
              </div>
            </>
          ) : (
            <div className="search-builder-hint">
              Попадёт в черновик страницы — нажмите «Сохранить», чтобы проверка начала молчать по
              этому трафику.
            </div>
          )}
          <div className="search-builder-rows">
            {rows.map((row, idx) => (
              <div
                key={idx}
                className={`search-builder-row${row.kind === 'group' ? ' is-group' : ''}`}
              >
                {idx > 0 ? (
                  <select
                    className="search-builder-join"
                    value={row.joinWith}
                    aria-label="Связь с предыдущим условием"
                    onChange={(e) =>
                      updateRow(idx, { joinWith: e.target.value === 'OR' ? 'OR' : 'AND' })
                    }
                  >
                    <option value="AND">И</option>
                    <option value="OR">ИЛИ</option>
                  </select>
                ) : (
                  <span className="search-builder-join" aria-hidden="true" style={{ visibility: 'hidden' }}>
                    И
                  </span>
                )}
                <button
                  type="button"
                  className={`search-builder-negate${row.negate ? ' is-on' : ''}`}
                  aria-pressed={row.negate}
                  aria-label="Отрицание условия (NOT)"
                  title="Отрицание условия"
                  onClick={() => updateRow(idx, { negate: !row.negate })}
                >
                  НЕ
                </button>
                {row.kind === 'term' ? (
                  <>
                    <FieldSelect
                      value={row.field}
                      onChange={(field) => updateRow(idx, { field })}
                    />
                    <OpSelect variant={variant} value={row.op} onChange={(op) => updateRow(idx, { op })} />
                    <input
                      type="text"
                      className="search-builder-value"
                      placeholder="Значение"
                      value={row.value}
                      onChange={(e) => updateRow(idx, { value: e.target.value })}
                    />
                  </>
                ) : (
                  <div className="search-builder-group">
                    <div className="search-builder-group-head">
                      <span>Группа</span>
                      <label className="search-builder-group-op">
                        Объединять через
                        <select
                          value={row.op}
                          onChange={(e) =>
                            updateRow(idx, { op: e.target.value === 'OR' ? 'OR' : 'AND' })
                          }
                        >
                          <option value="AND">И</option>
                          <option value="OR">ИЛИ</option>
                        </select>
                      </label>
                    </div>
                    <div className="search-builder-group-children">
                      {row.children.map((child, cidx) => (
                        <div key={cidx} className="search-builder-row search-builder-row-nested">
                          <button
                            type="button"
                            className={`search-builder-negate${child.negate ? ' is-on' : ''}`}
                            aria-pressed={child.negate}
                            aria-label="Отрицание условия (NOT)"
                            title="Отрицание условия"
                            onClick={() => {
                              const children = row.children.slice();
                              children[cidx] = { ...child, negate: !child.negate };
                              updateRow(idx, { children });
                            }}
                          >
                            НЕ
                          </button>
                          <FieldSelect
                            value={child.field}
                            onChange={(field) => {
                              const children = row.children.slice();
                              children[cidx] = { ...child, field };
                              updateRow(idx, { children });
                            }}
                          />
                          <OpSelect
                            variant={variant}
                            value={child.op}
                            onChange={(op) => {
                              const children = row.children.slice();
                              children[cidx] = { ...child, op };
                              updateRow(idx, { children });
                            }}
                          />
                          <input
                            type="text"
                            className="search-builder-value"
                            placeholder="Значение"
                            value={child.value}
                            onChange={(e) => {
                              const children = row.children.slice();
                              children[cidx] = { ...child, value: e.target.value };
                              updateRow(idx, { children });
                            }}
                          />
                          <button
                            type="button"
                            className="search-builder-remove"
                            disabled={row.children.length <= 1}
                            aria-label="Удалить условие в группе"
                            onClick={() => {
                              if (row.children.length <= 1) return;
                              updateRow(idx, {
                                children: row.children.filter((_, i) => i !== cidx),
                              });
                            }}
                          >
                            Удалить
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="search-builder-group-actions">
                      <button
                        type="button"
                        onClick={() =>
                          updateRow(idx, {
                            children: [
                              ...row.children,
                              { negate: false, field: 'src_ip', op: 'eq', value: '' },
                            ],
                          })
                        }
                      >
                        + условие в группе
                      </button>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  className="search-builder-remove"
                  disabled={rows.length <= 1}
                  aria-label={row.kind === 'group' ? 'Удалить группу' : 'Удалить условие'}
                  onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                >
                  Удалить
                </button>
              </div>
            ))}
          </div>
          {search ? (
            <div className="search-builder-hint" style={{ marginTop: 8 }}>
              Текущий запрос: <code>{search}</code>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === 'mine' ? (
        <div className="search-builder-tab-panel">
          <div className="search-templates-toolbar">
            <button
              type="button"
              onClick={async () => {
                const name = window.prompt('Название шаблона');
                if (!name || !search.trim()) {
                  toast('Нужны название и непустой запрос', 'warn');
                  return;
                }
                try {
                  await createSearchTemplate({ name, query: search });
                  toast('Сохранено', 'success');
                  void loadTemplates('mine');
                } catch (e) {
                  toast(e instanceof Error ? e.message : 'Ошибка', 'error');
                }
              }}
            >
              Сохранить текущий
            </button>
            <button type="button" onClick={() => void loadTemplates('mine')}>
              Обновить
            </button>
          </div>
          <div className="search-templates-hint">
            Личные шаблоны хранятся на сервере и доступны только вашей учётной записи.
          </div>
          <div className="search-templates-list">
            {!mine.length ? (
              <EmptyState
                compact
                title="Нет личных шаблонов"
                description="Сохраните текущий запрос в конструкторе: шаблон останется только у вашей учётной записи."
              />
            ) : (
              mine.map((t) => (
                <div key={t.id} className="search-template-card">
                  <div className="search-template-card-head">
                    <div className="search-template-name">{t.name}</div>
                  </div>
                  <div className="search-template-query">{t.query}</div>
                  <div className="search-template-actions">
                    <button
                      type="button"
                      onClick={() => {
                        onApply(t.query);
                        onOpenChange(false);
                      }}
                    >
                      Применить
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm('Удалить шаблон?')) return;
                        try {
                          await deleteSearchTemplate(t.id);
                          void loadTemplates('mine');
                        } catch (e) {
                          toast(e instanceof Error ? e.message : 'Ошибка', 'error');
                        }
                      }}
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {tab === 'all' ? (
        <div className="search-builder-tab-panel">
          <div className="search-templates-toolbar">
            <button type="button" onClick={() => void loadTemplates('all')}>
              Обновить
            </button>
          </div>
          <div className="search-templates-hint">
            Шаблоны всех пользователей. Чужие можно только применить.
          </div>
          <div className="search-templates-list">
            {!all.length ? (
              <EmptyState
                compact
                title="Нет общих шаблонов"
                description="Когда пользователи сохранят шаблоны, они появятся в этом списке."
              />
            ) : (
              all.map((t) => (
                <div key={t.id} className="search-template-card">
                  <div className="search-template-card-head">
                    <div className="search-template-name">{t.name}</div>
                    <div className="search-template-author">{t.owner || t.username || ''}</div>
                  </div>
                  <div className="search-template-query">{t.query}</div>
                  <div className="search-template-actions">
                    <button
                      type="button"
                      onClick={() => {
                        onApply(t.query);
                        onOpenChange(false);
                      }}
                    >
                      Применить
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
