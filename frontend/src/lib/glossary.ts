/** Shared RU product language (P3). API field names stay English. */

export const TERM = {
  hunts: 'Охоты',
  hunt: 'Охота',
  episode: 'Эпизод',
  episodes: 'Эпизоды',
  peer: 'Пир',
  peers: 'Пиры',
  peerHint: 'связанный узел / IP',
  scope: 'Область',
} as const;

export const COPY = {
  episodesLoadFailed: 'Не удалось загрузить эпизоды',
  huntsLoadFailed: 'Не удалось загрузить охоты',
  huntsEmptyTitle: 'Нет охот',
  huntsEmptyDesc:
    'Сохраните текущий вид карты кнопкой «Сохранить охоту»: период, группировка и фильтры останутся в одном месте.',
  huntDeleteConfirm: 'Удалить охоту?',
  huntsLoading: 'Загрузка охот…',
  peersHead: 'Пиры источника',
  peersEmpty:
    'Нет связей за период. На карту попадают только пары адресов с координатами; если дуга на карте есть, откройте «На карте» с тем же запросом.',
  peersLoading: 'Загрузка пиров…',
  /** @deprecated Prefer i18n `login.sub` on LoginPage. */
  loginLocal: 'Учётная запись на этом сервере',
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
