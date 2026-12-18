/** Shared RU product language (P3). API field names stay English. */

export const TERM = {
  hunts: 'Охоты',
  hunt: 'Охота',
  episode: 'Эпизод',
  episodes: 'Эпизоды',
  peer: 'Связь',
  peers: 'Связи',
  peerHint: 'связанный узел / IP',
  scope: 'Область',
  /** Map edge / arc count in a saved hunt view. */
  huntEdges: 'Связи на карте',
  huntThreshold: 'Порог срабатывания',
  reputation: 'Репутация',
  reputationList: 'Список',
  reputationRange: 'Диапазон',
  reputationPause: 'Пауза: снят с карты, конфиг сохранён',
} as const;

export const COPY = {
  episodesLoadFailed: 'Не удалось загрузить связанные алерты',
  huntsLoadFailed: 'Не удалось загрузить охоты',
  huntsEmptyTitle: 'Нет охот',
  huntsEmptyDesc:
    'На карте откройте «Действия» → «Сохранить охоту»: период, группировка и фильтры останутся в одном месте.',
  huntDeleteConfirm: 'Удалить охоту?',
  huntsLoading: 'Загрузка охот…',
  huntsRefreshing: 'Обновление…',
  huntRunConfirm: 'Запустить охоту по сохранённому виду карты?',
  huntEdgeHint: 'Число связей на карте в этом виде (напр. ≥50). Порог 0 — расписание нельзя включить.',
  huntRatioHint: 'Во сколько раз стало больше связей, чем в прошлый запуск',
  huntThresholdRequired: 'Укажите порог ≥1, иначе расписание нельзя сохранить включённым.',
  installProfileHint:
    'Профиль задаётся при установке по ёмкости узла (малый / средний / большой) и задаёт исходные пороги; правки на странице их переопределяют.',
  engineDisabledBanner: 'Модуль аномалий выключен на сервере. Включите его в конфигурации службы.',
  engineDisableConfirm:
    'Поиск выключится после «Сохранить». До этого движок работает.',
  engineDirtyLeave: 'Есть несохранённые правки. Уйти без сохранения?',
  engineThresholdImpact: 'После сохранения действует со следующего прохода проверки.',
  peersHead: 'Связи источника',
  peersEmpty:
    'Нет связей за период. На карту попадают только пары адресов с координатами; если дуга на карте есть, откройте «На карте» с тем же запросом.',
  peersLoading: 'Загрузка связей…',
  closeConfirmHint: 'Потребуется подтверждение; закрытие необратимо',
  closeIrreversible: 'Закрытие необратимо',
  investigateHint: 'Разбор на карте: контекст, связи, действия',
  mapHint: 'Тот же запрос и период на карте',
  peersActionHint: 'Связанные пары адресов за период карты',
} as const;

export function scopeLabel(scope: string): string {
  switch (scope) {
    case 'read':
      return 'Чтение';
    case 'ops':
      return 'Операции';
    case 'admin':
      return 'Админ';
    default:
      return scope;
  }
}

export function scopeOptionLabel(scope: 'read' | 'ops' | 'admin'): string {
  switch (scope) {
    case 'read':
      return 'Чтение: карта и просмотр';
    case 'ops':
      return 'Операции: приём логов и загрузки';
    case 'admin':
      return 'Админ: полный доступ';
  }
}
