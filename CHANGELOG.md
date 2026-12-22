# Changelog

Формат основан на [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/).
Версии — [SemVer](https://semver.org/lang/ru/).

## [Unreleased]

### Changed
- **Dozzle**: образ **v11.6.4** (`docker-compose`, `export-images`).

## [2.8.24] — 2026-12-21

Патч: Impeccable Operate — мониторинг, резервные копии, безопасность, API-токены, репутация и логин.

### Changed
- **Мониторинг**: health ведёт тихим потоком, а не TLS; стадии конвейера нейтральные при 0/с; графики не растягивают пустую шкалу.
- **Резервные копии**: операторский текст restore и журнал снимков; источник «снимок» на карте остаётся в URL.
- **Безопасность**: журнал входов группами; копирайт сессий и отклонённых запросов.
- **API-токены**: открытый баннер служебных токенов; квитанция с главным действием «Скопировать».
- **Репутация**: список открывает карту с группировкой по IP и дугами попаданий.
- **Логин**: без IP хоста под формой, понятнее ожидание входа.
- **Образы**: nginx `1.30.8-alpine` → `1.30.9-alpine`.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.25.0**
- Продуктовая версия: **2.8.24**

## [2.8.23] — 2026-12-16

Патч: Impeccable Operate tour — Access (Users/Security/API tokens), TLS health, ChangePassword/Profile + прочий polish.

### Changed
- **Access**: Users / Security / API-токены — polish квитанций, env-деталей, never-expiry (border-not-dot), nav «Сертификаты».
- **TLS / System**: health-strip и badges; system alert `tls_missing_cert` при отсутствии сертификата.
- **ChangePassword / Profile**: пароль только на `/change-password`; Profile — ссылка с `?next=/profile`; prefs timeout; toast / Cancel / SESSION_END_WARN.
- **Прочий Operate polish** с тура (Map/Anomalies/Parsers/System и связанные backend/map/parsers правки).

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.25.0**
- Продуктовая версия: **2.8.23**

## [2.8.22] — 2026-12-09

Патч: Impeccable Operate leftovers — API-токены, HTTPS, резервные копии + Access polish.

### Changed
- **API-токены**: дефолт read+90д с ack для ops/admin/never; жёсткая квитанция секрета; revoke danger+правда; warn по env-токенам; `last_used_at` / `env` в списке.
- **HTTPS (`/tls`)**: scary Apply с reauth; preview PEM (`POST /tls/preview`); health-strip; `*.bak` при Update; end-state + recovery.
- **Резервные копии**: ручной снимок и расписание равноправны; явный путь аварийного restore (CLI); confirms как Security; strip+kv; «на диске» / typed delete для sole/newest.
- **Access**: Profile / Users / Security / ParserTest / reauth — 403 на неверный confirm password (сессия не умирает); dialog dismiss/trap.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.24.0**
- Продуктовая версия: **2.8.22**

## [2.8.21] — 2026-12-07

Патч: Login polish + Map critique follow-ups (peek, dock, mobile, DSL).

### Changed
- **Login**: убраны лишние sub/host/continue/footer; спокойный auth craft.
- **Карта**: anomaly peek на карте; сворачиваемая легенда; learning-статус; Esc/чипы фокуса; DSL-подсказка поиска; предупреждения тяжёлых запросов; soft loading; glass chrome; **≤640px** — overlay-nav, wrap topbar, bottom sheets.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.21**

## [2.8.20] — 2026-12-07

Патч: Login/Map UX (Impeccable critique) + PRODUCT/DESIGN context.

### Changed
- **Login**: спокойные informative ошибки и help-footer; хост под брендом; notice истекшей сессии; без gradient на названии; Role Radius полей; loading «Проверка сессии…».
- **Карта**: «Отображение» → **Вид** / **Данные**; чипы активных фильтров под chrome; фазы загрузки + «Повторить»; RU-копирайт (Разрешено/Заблокировано, тепловая карта, подсеть /24, «К прямому эфиру»).
- **Design context**: `PRODUCT.md`, `DESIGN.md`, `.impeccable/config.json` + `design.json`, live config для frontend.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.20**

## [2.8.19] — 2026-12-07

Патч: frontend image nginx `1.30.8-alpine` + `@types/node` patch.

### Changed
- **Frontend image**: nginx `1.30.7-alpine` → `1.30.8-alpine` (digest pinned).
- **Dev**: `@types/node` `22.20.5` → `22.20.7`.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.19**

## [2.8.18] — 2026-12-04

Патч: UI audit follow-ups (nav, empty, chrome, hints).

### Changed
- **UI**: nav «Парсеры» → пункт **Правила**; empty Аномалий вне таблицы; MapLibre ctrl в токенах; status-pill/health без пилюль/точек; snap spacing/type; контраст суши на глобусе; длинные page-hint за `<details> Подробнее`; широкие таблицы denser + sticky «Имя» на Парсерах; subgroup auto-open от маршрута не пишется в localStorage.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.18**

## [2.8.17] — 2026-12-04

Патч: порядок и chrome сайдбара.

### Changed
- **UI / сайдбар**: «Движок аномалий» и «Репутация» выше «Эксплуатация»; type/spacing snap, caret SVG, сильнее иерархия секций.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.17**

## [2.8.16] — 2026-12-04

Патч: суша на глобусе через `countries.geojson`.

### Fixed
- **Карта / глобус**: суша через MapLibre GeoJSON fill (`countries.geojson`) + ocean background; не зависим от CARTO water tiles.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.16**

## [2.8.15] — 2026-12-04

Патч: океаны на глобусе (CARTO water `$type` filter).

### Fixed
- **Карта / глобус**: CARTO `water` filter `geometry-type` → `$type` (MapLibre v5+), океаны снова рисуются и континенты читаются на сфере.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.15**

## [2.8.14] — 2026-12-04

Патч: континенты на глобусе (CARTO land background).

### Fixed
- **Карта / глобус**: background CARTO = суша; больше не перекрашиваем сферу в ocean (континенты снова видны, океаны — fill `water`).

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.14**

## [2.8.13] — 2026-12-04

Патч: сворачивание сайдбар-подгрупп с badge и читаемый глобус.

### Fixed
- **UI / сайдбар**: подгруппы с badge (Парсеры, GeoIP) снова сворачиваются; force-open только на активном маршруте.
- **Карта / глобус**: сфера больше не красится chrome `#131209`; ocean token + fog с контрастом к space.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.13**

## [2.8.12] — 2026-12-03

Патч: сайдбар IA «Разбор»/«Настройка», тише карта и auth, Dozzle v11.6.0.

### Changed
- **UI / сайдбар**: IA «Разбор» + «Настройка»; подгруппы Эксплуатация / Парсеры / GeoIP / Доступ (сворачиваемые, persist в `localStorage`).
- **UI**: auth без radial wash, text-gradient бренда; accent `#6b8fb8` / `#3b6ea5`; кнопки `8×12`; type/spacing snap.
- **Карта**: тише дуги (alpha/width); легенда всегда on; без flash «Нет данных»/белого canvas при CARTO.
- **Мониторинг**: overview без двух равных карточек — плотный асимметричный блок.
- **Dozzle**: образ **v11.6.0** (`docker-compose`, `export-images`).

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.12**

## [2.8.11] — 2026-12-03

Патч: режим Глобуса снова сфера после подгрузки CARTO, без плоского сдвига.

### Fixed
- **Карта / глобус**: `setStyle` CARTO больше не сбрасывает projection в mercator; после settle — `applyGlobeFitZoom` вместо flat-map zoom (#246).

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.11**

## [2.8.10] — 2026-12-03

Патч: status без точек, пунктуация UI без middot/em dash.

### Changed
- **UI**: status/health/container — цветная левая кромка вместо декоративных точек (#244).
- **Копирайт**: middot и em dash в операторских строках → запятые / двоеточия / скобки (#244).

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.10**

## [2.8.9] — 2026-12-03

Патч: глобус без basemap-лейблов, тихие точки на карте, sticky scroll мониторинга, chrome polish.

### Fixed
- **Карта / глобус**: скрываются все symbol-слои CARTO (и повторно на idle после projection/style), как на 2D при выключенных «Названиях стран» (#241).
- **Мониторинг**: sticky chrome `.content-chrome` с `top: 0` внутри scrollport `.content` — без щели 52px на всех вкладках (#241).

### Changed
- **Карта**: точки тише дуг (`--map-node-rgb`, меньше радиус/opacity) (#241).
- **UI**: status/health pills без glow; `document.title` / Dozzle / nav aria — двоеточие вместо em dash (#242).

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.9**

## [2.8.8] — 2026-12-03

Патч: карта и Hallmark UI polish, hardening API schema и SSH firewall.

### Changed
- **Карта**: дуги — поток source→target, muted allow / sharp block, dim siblings при выборе; цвета из `--map-arc-*-rgb`.
- **Карта**: старт с token-bg до CARTO (без белой вспышки); чипы фильтров и baseline только в панели «Фильтры».
- **UI**: роли кнопок quiet / primary / ghost / danger; шкала `--space-*`; dropdown clamp через `100cqi` (не `100vw`).
- **Система**: числа в таблице коннекторов выровнены вправо; meta без middle-dot.

### Fixed
- **API**: жёстче schema validation для request bodies (#235).
- **Установка**: усилен allow SSH до enable firewalld/UFW (#234).
- **Frontend**: knip — `MapFilterChipsBar` больше не экспортируется (#239).

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.8**

## [2.8.7] — 2026-12-02

Патч: установщик больше не отрезает SSH при включении UFW/firewalld.

### Fixed
- **Установка**: перед `ufw --force enable` / `firewall-cmd --reload` открывается SSH (профиль OpenSSH / service ssh и порты из `sshd_config`, иначе 22).

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.7**
- Уже отрезанный хост: с консоли `sudo ufw allow OpenSSH && sudo ufw reload` (или `--add-service=ssh` в firewalld).

## [2.8.6] — 2026-12-02

Патч: выпадающие панели карты снова нормальной ширины.

### Fixed
- **Карта**: панели фильтров / слоёв / конструктора поиска снова `width` + `max-width: calc(100vw - …)` вместо `100%` от кнопки (после Hallmark-замены `100vw`).

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.6**

## [2.8.5] — 2026-12-02

Патч: Hallmark-polish UI — пустые значения «н/д», карта, светлая/тёмная тема.

### Changed
- **UI**: пустые поля показывают «н/д» вместо тире; operator copy без em/en dash.
- **Тема**: soft-токены и контраст для светлой и тёмной схем; единый chrome контролов (поля / кнопки / сегменты).
- **Система / карта**: health без side-stripe, info-dock без glass; toast и алерты с hairline-бордером по статусу.

### Fixed
- **Карта**: закрытая панель Details не остаётся в a11y-дереве; тосты API вместо сырого `HTTP 500`.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.5**

## [2.8.4] — 2026-11-20

Патч: GeoIP upload — не маскировать ранний 413/409 в HTTP 502 за nginx.

### Fixed
- **GeoIP**: при раннем отклонении `/upload-geo` тело запроса сливается (nginx `proxy_request_buffering off`), UI при 502 подсказывает OOM / curl с сервера.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.4**
- Большой CSV на профиле small по-прежнему может убить backend по OOM — заливка с сервера: [docs/geoip.md](docs/geoip.md).

## [2.8.3] — 2026-11-20

Патч: третий вариант доступа к сайту — HTTPS с редиректом.

### Changed
- **Установка**: в «Доступ к сайту» снова три режима — HTTP, HTTPS, HTTPS с перенаправлением HTTP→HTTPS (без отдельного yesno).

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.3**

## [2.8.2] — 2026-11-20

Патч: зависание установщика на шаге пароля администратора (whiptail).

### Fixed
- **Установка**: whiptail msgbox/passwordbox больше не рисуются в pipe внутри `$(...)` — UI всегда на `/dev/tty`; пароль админа читается без внешнего command substitution.

### Notes
- **тестовый / pre-release**
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.2**

## [2.8.1] — 2026-11-20

Патч: единый деинсталлятор и интерактивный `update.sh` (проверка скриптов установки).

### Changed
- **Удаление**: `deploy/uninstall.sh` как у установщика — OS-бэкенды, TUI только «безопасное» / «полное»; CLI `--stop` сохранён.
- **Обновление**: `update.sh` — welcome, аудит версий, пакет, план stop/start, gauge; `--yes` / `FORCE=1` для CI.
- Убраны OS-обёртки `uninstall_*.sh`.

### Notes
- **тестовый / pre-release** — для проверки install / uninstall / update на стенде.
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.1**
- Обновление с 2.8.0: `update.sh` 2.8.1 (recreate не обязателен для данных; достаточно нового пакета).

## [2.8.0] — 2026-11-19

Минор после 2.7.0: редактируемые парсеры CEF/KV, исключения и полировка движка аномалий, репутация из UI, экспорт карты и HIG-фиксы.

### Added
- **Парсеры**: UserGate / FortiGate / Generic в ClickHouse (`parser_rules`) с hot reload; страница `/parsers` — CRUD, dry-run, enable/priority, русские подписи и how-to. Cisco ASA / FTD остаются встроенными.
- **Движок аномалий**: у каждой проверки своё исключение тем же конструктором, что поиск на карте.
- **Репутация**: интервал опроса URL-фидов на `/reputation` (1–168 ч, по умолчанию 6) без рестарта.
- **Карта**: экспорт PNG (MapLibre + deck.gl).
- **Демо аномалий**: `scripts/emulate-map-load.ps1` (`-Recipes`, `-AnomalyOnly`) и seed-скрипты карты; материалы meetup в `docs/presentations`.

### Changed
- **Аномалии**: человекочитаемые типы; «Закрыть» (ack) на `/anomalies` и `/investigate`; пиры по окну алерта; секции «Расписание» / «Чувствительность»; проверки ближе к разбору аналитика (порты, enterprise hosts, reputation / new country / beacon / surge).
- **Профили**: рекомендация — меньший класс по CPU и RAM; `tiny` / байтовая очередь ingest / `xlarge` от 64 ГиБ RAM.
- **UI (HIG)**: active nav, типографика, operator-facing copy, loading→retry, компактные empty charts; конструктор «НЕ» как toggle-chip.

### Fixed
- **Безопасность**: счётчики «Отклонённые запросы» снова считают CSRF / proxy-gate / лимит API (`UInt64` из ClickHouse).
- **Парсеры**: `GET /api/parsers` не отдаёт 500 на `priority` / битый `spec_json`; ensure `parser_rules` перед seed.
- **GeoIP**: стриминговая выгрузка CSV больших баз без `Failed to fetch`.
- **Конструктор / sheet исключений**: колонки поля и «НЕ», ширина sheet ~1120px, value в группах условий.
- **Hunts / карта**: меню «Ещё» у одной строки; PNG-экспорт MapLibre v6 (`preserveDrawingBuffer`); демо lateral_fanout только в gray enterprise nets.
- **`/ready`**, бэкап журнала аномалий, HTTP keep-alive и бюджет скана аномалий.

### Notes
- OpenAPI API doc version: **1.23.0**
- Продуктовая версия: **2.8.0**
- Схема ClickHouse: таблица `parser_rules` (Ensure* / `init.sql`).
- Обновление с 2.7.0: `update.sh` 2.8.0 (recreate **backend** + **frontend**). Уже стоящий сервер не пересчитывает профиль сам: `./scripts/tune-resources.sh`.

## [2.7.0] — 2026-11-12

Минор: стабильный пакет после train 2.6.1–2.6.15 — multi-port syslog connectors, dismiss system alerts, HIG admin UI, Pipeline/syslog metrics.

### Added
- **Syslog connectors** (multi-port): CRUD в UI `/connectors`, Apply → `syslog-ng.d/zz_connectors.conf` + reload; порты `5514-5529`; per-connector метрики на `/system` → Pipeline; `traffic_logs.connector_id`; API `/api/connectors*`.
- **System alerts dismiss**: скрытие warn-алертов на `/system` (`POST/DELETE /api/system/alerts/ack`); error-алерты скрыть нельзя.
- **Пользователи**: включение/выключение УЗ (`POST /api/users/{username}/enabled`); нельзя выключить себя и последнего активного администратора.
- **Коннекторы**: «Изменить» (имя/порт/протоколы без пересоздания) и «Перезапуск»; статус ВКЛ/ВЫКЛ по `enabled` + `last_event_at`.
- **scripts/load-test-connectors.ps1**: режим `-Soak` для длительной нагрузки.

### Changed
- **Admin UI (Apple HIG)**: table density, quieter actions, progressive disclosure, page commands из шапки в контент, More-меню на Users/Connectors, форма «Добавить фид» в модалке.
- **Карта**: минимальный период **1h**; окна часов читают `traffic_edges_hourly`; быстрее поиск (debounce, IP/port fast-path, один in-flight GetMap).
- **stats-collector**: CPU как доля хоста (шкала Dozzle); память `usage − inactive_file`; тексты алертов EPS vs CPU разделены.
- **Dozzle**: **v11.4.2**; Pipeline: колонка Backend EPS и корректный scrape syslog-ng (prometheus + legacy).

### Fixed
- **syslog-ng stats**: `stats-with-legacy(yes)`, attribution `input/output_events` и `dst_network` / delivered; UI больше не подставляет backend EPS при пустом scrape.
- **Коннекторы Apply**: `volume-perms` на `./syslog-ng.d` (uid 101).
- **SPA**: retry/timeout lazy-chunks и проверки сессии; клипы меню и лишний x-scroll таблиц.

### Notes
- OpenAPI API doc version: **1.21.0**
- Продуктовая версия: **2.7.0**
- Схема ClickHouse: `EnsureTrafficLogsConnectorID` (`connector_id`).
- Обновление с 2.6.0: `update.sh` 2.7.0 (recreate **backend** + **frontend** + **syslog-ng**; при профиле dozzle — recreate `dozzle`; stats-collector при смене метрик CPU/mem).

## [2.6.0] — 2026-11-03

Минор: профиль и сессии, карта «город—страна», HIG triage UX, hardening образов и Scorecard на main.

### Added
- Страница **/profile**: смена пароля, тема UI и группировка дуг карты; prefs на сервере (`users.json`); `PATCH /api/auth/me/preferences`.
- Session registry: активные UI-сессии, отзыв одной / всех (`/api/auth/sessions*`); политика lockout логина; сводка **Безопасность** (`GET /api/system/security`).
- Карта: группировка **Город — страна** (`group_by=city_country`); «Скрыть связи внутри страны» в этом режиме.

### Changed
- Аномалии / навигация / мониторинг / логин / карта: HIG-полировка (inline triage, без лишней вкладки «Разбор», chrome карты в «Отображение», светлая/тёмная тема, Dozzle **v11.4.0**).
- Релизы: подписи как `.sigstore` для Scorecard Signed-Releases; контракт CI coverage ≥80% и promote-gates после слияния train в main.

### Security
- Trivy Image scan: сброс CRITICAL по compose-образам (#148).
- syslog-ng: `pyasn1` **0.6.5**, pin `oauthlib`; runtime digests Alpine/Node, nginx / Go build pins; frontend overrides (minimatch / undici / zod и др.).

### Fixed
- Глобус: длинные дуги (например RU↔AU) больше не отфильтровываются.
- CI: golangci/gofmt, knip, MapLibre typing, SPA smoke после удаления upload с карты.

### Notes
- OpenAPI API doc version: **1.19.0** (prefs, sessions, security summary, login-policy, city_country)
- Продуктовая версия: **2.6.0**
- Схема ClickHouse (ga_schema_version): без изменений Ensure*.

## [2.5.0] — 2026-09-11

Минор: redesign SPA (HIG), command palette, усиление edge/auth, пороги аномалий в UI и интервал обновления карты.

### Added
- **Command palette** (`Ctrl/⌘K` или `/`): быстрый переход по страницам, команды карты и параметры (тема, плотность).
- **Интервал обновления карты**: пресеты 30 с / 1 мин / 5 мин (по умолчанию 5 мин), сохранение в `localStorage`.
- **Живой счётчик сетей предприятия** на карте (из ClickHouse, без устаревшего scan-cache).
- **Re-auth паролем** для чувствительных cookie-действий: logout-all, УЗ (reset password), API-токены (create / rotate / delete), загрузка TLS PEM.
- **Ротация именованных API-токенов**: `POST /api/tokens/{id}/rotate` (новый secret один раз; id/name/scope/expires сохраняются).
- **Proxy gate** (`GA_REQUIRE_PROXY`, в compose по умолчанию `1`): прямой доступ к backend `:8080` режется — только nginx / loopback / Bearer.
- **API threat protection**: SpikeArrest (`GA_API_RATE_LIMIT_RPS` / `GA_API_RATE_BURST`), injection/path guard, жёсткие JSON-лимиты, security headers на API; HSTS и снятие `Server` на nginx.
- **Настройки порогов детекторов** на `/anomalies/engine` с группированной справкой; overrides в `anomaly_settings.json`, сброс к профилю без рестарта.
- Страница **404** в SPA; секции навигации **Рабочее место / Разбор / Система / Данные / Доступ**; ссылки Access в Settings nav.

### Changed
- SPA: токены Geist, иконки Phosphor, finish-states / skeleton, z-index токены карты, общий sidebar CSS, polish collapsed-sidebar.
- Окно обучения аномалий: `beaconing` (как `new_country_dst`) **не** срабатывает, пока `learning=true`.
- Beaconing-детектор ускорен, таймаут увеличен; фикс cast IP для beaconing / `horizontal_scan`.
- Geo CSV export стримится; scan-запросы всегда с верхней границей.
- Trusted proxies: DNS `frontend` резолвится заранее и с retry (proxy-gate не режет UI при позднем DNS).
- Compose v5: совместимость `pids_limit` с `deploy.resources.limits`; proxy-gate health probes; syslog-ng read-only persist path.
- Backend: разбиение httpapi routes / anomaly detectors, `jsonfile.Store`, `jobscheduler.Loop`, буферы колонок CH, парсеры FortiGate/UserGate/FTD без лишних map-аллокаций (perf).

### Fixed
- Дуги карты за пределами viewport; раскладка search bar на `/hunts`.
- TLS cert upload UX; клики нижней навигации в свёрнутом sidebar.
- Nil-receiver / batch leak / in-flight gauge leak в ingest path.
- CI: flaky npm audit (retry + timeout); Image scan (Alpine/CH apt, Go toolchain, `golang.org/x/crypto`); Dependabot vitest/js-yaml.

### Security
- Re-auth + token rotate + proxy gate + rate limit + strict request schema (`additionalProperties: false`).
- Nginx security headers (HSTS без `preload`, CSP/frame/referrer и снятие `Server`).
- Runtime image upgrades и bump crypto для SSH DoS CVE в Image scan.

### Notes
- OpenAPI API doc version: **1.17.0** (reauth / rotate / строгие request schemas)
- Продуктовая версия: **2.5.0**
- Cookie-клиенты чувствительных мутаций обязаны передавать `current_password`; Bearer может опустить reauth.
- Схема ClickHouse (`ga_schema_version`): без изменений Ensure*.

## [2.0.0] — 2026-08-23

### Added
- **Anomaly Engine v1**: журнал аномалий на карте — `port_scan`, `horizontal_scan`, `blocked_surge`, `new_country_dst`, `rep_new_peer`; `GET /api/anomalies`, `/summary`, `/status`, `POST /ack`; фоновый скан каждые 5 мин; полоска и панель на карте. `ANOMALY_ENABLED` (по умолчанию true). OpenAPI **1.12.0**.
- Аномалии: назначение на УЗ (`POST /api/anomalies/{fp}/assign`, таблица `anomaly_assignments`); в списке поля `assigned_to` / `ack_by`; `GET /api/users/directory` для выбора исполнителя. При закрытии УЗ закрывшего проставляется, если исполнитель ещё пуст. OpenAPI **1.13.0**.
- Карта: баннер активного алерта («На карте») и кнопка **Live-карта** — сброс фильтров к live-виду.
- CI: сборка Docker-образов backend / frontend / stats-collector (`scripts/ci-docker-build.sh`); frontend — дым `/health` после `docker build`
- CI: Trivy image scan для `balabit/syslog-ng:4.11.0` (вход `:514`, тот же тег что в compose)
- CI: `govulncheck` по backend / stats-collector / pkg/chconn / pkg/syslogngstats (`scripts/ci-govulncheck.sh`)
- Релиз: SBOM установочного пакета — CycloneDX + SPDX (`scripts/ci-sbom.sh`, Syft v1.51.0) в Assets вместе с `geoatlas-X.Y.Z.tar.gz`

### Fixed
- Карта: полоска аномалий и подсказка о лимите связей не перекрывают друг друга — общая колонка сверху
- Карта: легенда «Статус трафика» не перекрывает панель аномалий — оба блока в правой колонке
- CI: frontend image smoke — nginx стартует без compose DNS (`--add-host backend:127.0.0.1`); раньше `host not found in upstream "backend"`
- CI / образы: Go **1.25.13** (stdlib `net/url`, `crypto/tls`, `net/http`, `encoding/asn1`); `setup-go` `check-latest: true`, `golang:1.25.13-alpine`

### Changed
- OpenAPI **1.14.0**: JSON schemas for users/tokens/events.series/geo/reputation/system history·backups·tls (frontend type-safety).
- Frontend: API modules prefer OpenAPI-generated types (`ApiJson` supports 200/201); Map viz chrome hook + `MapChromeProvider`; System stats/charts hooks; Playwright `system.spec.ts`.
- CI: GitHub Actions запинены по commit SHA (`checkout`, `setup-go`, `setup-node`, CodeQL, golangci-lint, buildx) — как Trivy/Hadolint/Syft
- CI: `concurrency: cancel-in-progress`; на PR Playwright / ClickHouse / fuzz / docker — только если изменились их деревья (`dorny/paths-filter`); push в `main`/`develop` гоняет все job'ы
- CI: Hadolint валит job на правилах severity `error` (`failure-threshold: error`); warning/info по-прежнему в Security tab
- Установка и обновление на сервере только из локального `geoatlas-X.Y.Z.tar.gz`: нет `git clone` / `git pull`, установщик не ставит пакет `git`, нет `--download` и curl-установки одним скриптом с GitHub. `install-meta.json` берёт версию из пакета, не из git.
- ClickHouse image: `clickhouse/clickhouse-server:25.8.29.51` → `25.8.30.16` в compose, image scan и CI integration, чтобы подтянуть Ubuntu package security fixes для контейнерного образа.

### Breaking
- Полный rebrand **network-monitor → geoatlas**: Go-модуль `geoatlas`, бинарь `geoatlas`, каталог `/opt/geoatlas`, `COMPOSE_PROJECT_NAME=geoatlas`, env `GA_*`, cookie `ga_session` / `ga_csrf`, ingest-маркеры `@@ga/…`, бэкапы `ga-*`, пакет `.ga-package`. Обратной совместимости с `network_monitor`, `NM_*`, `@@nm/`, `nm-*` бэкапами и `/opt/network-monitor` нет — только чистая установка.

### Notes
- OpenAPI API doc version: **1.14.0**
- Продуктовая версия: **2.0.0**
- GitHub: репозиторий `varlahin-gena/geoatlas`

## [1.0.0] — 2026-07-23

Первый стабильный релиз ГеоАтлас (geoatlas).

### Added
- Именованные API-токены со scopes `read` | `ops` | `admin` (`/api/tokens`, UI `/api-tokens.html`, файл `API_TOKENS_FILE`)
- Ротация env Bearer через `API_AUTH_PREVIOUS_TOKEN`
- `last_drop_at` и edge-triggered логи при queue drops
- Адаптивный drain ingest при shutdown (отдельный бюджет от HTTP)
- Классификация retry ClickHouse по `code: N` + permanent code map
- `geojob.Store` / `MaintenanceStore` — geojob не импортирует `migrate`
- ClickHouse SQL/DDL SoT в `adapter/clickhouse` (пакет `storage` удалён)
- CI coverage smoke (≥40% на критичных пакетах)

### Security
- CSRF, cookie-сессии, роли administrator/operator
- `ValidateSecurity` блокирует insecure placeholders без `GA_ALLOW_INSECURE=1`

### Notes
- OpenAPI API doc version: **1.2.0**
- Продуктовая версия (этот файл / git tag): **1.0.0**

[2.8.24]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.24
[2.8.23]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.23
[2.8.22]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.22
[2.8.21]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.21
[2.8.20]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.20
[2.8.19]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.19
[2.8.18]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.18
[2.8.17]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.17
[2.8.16]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.16
[2.8.15]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.15
[2.8.14]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.14
[2.8.13]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.13
[2.8.12]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.12
[2.8.11]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.11
[2.8.10]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.10
[2.8.9]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.9
[2.8.8]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.8
[2.8.7]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.7
[2.8.6]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.6
[2.8.5]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.5
[2.8.4]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.4
[2.8.3]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.3
[2.8.2]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.2
[2.8.1]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.1
[2.8.0]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.8.0
[2.7.0]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.7.0
[2.6.0]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.6.0

[2.5.0]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.5.0
[2.0.0]: https://github.com/varlahin-gena/geoatlas/releases/tag/v2.0.0
[1.0.0]: https://github.com/varlahin-gena/geoatlas/releases/tag/v1.0.0
