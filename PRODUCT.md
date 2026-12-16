# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

**Viewport / devices:** desktop-only product. Mobile and phone layouts are **out of scope** for design, critique fixes, and QA priority — the system is not intended for use on mobile devices. Do not spend critique polish or feature work on ≤640px / touch targets unless the user explicitly reopens that scope.

## Users

Primary user: оператор SOC у карты — разбирает географию и характер потоков МСЭ, аномалии и алерты в одном рабочем месте.

Other confirmed roles (not primary for design priority):
- `administrator` — настройка appliance (парсеры, GeoIP, репутация, система, пользователи).
- `dashboard` — длительная сессия, сценарий видеостены.
- Default login: `admin` (`administrator`).

## Product Purpose

ГеоАтлас — self-hosted визуализатор трафика МСЭ: принимает syslog, парсит логи вендоров, хранит события в ClickHouse и показывает связи на 2D-карте и 3D-глобусе.

Success: быстрее понять, откуда и куда идёт трафик, что заблокировано/разрешено, где аномалии и скомпрометированная репутация IP — без переключения в отдельный SIEM для базового разбора.

## Positioning

География и характер потоков МСЭ на карте; репутация IP, аномалии, охоты и разбор алерта живут рядом с картой, а не в отдельных инструментах. Это не замена SIEM и не cloud/SaaS: один Linux-хост (appliance), IPv4-only, доставка at-most-once.

## Operating Context

- Установка одним пакетом на Ubuntu 20.04+ / Oracle Linux 8+ / RHEL-совместимые; UI за nginx (порты 80/443), syslog `:514`.
- Роли UI/API: `administrator` / `operator` / `dashboard`.
- Основные маршруты: карта `/`, аномалии, investigate, hunts; админ-страницы (система, коннекторы, парсеры, GeoIP, пользователи, токены).
- Command palette `Ctrl/⌘K`.
- Локальная разработка фронта: `cd frontend && npm run dev` → `http://127.0.0.1:5173`.

## Capabilities and Constraints

Confirmed:
- Парсеры: UserGate, FortiGate, Cisco ASA, Cisco FTD, KUMA SIEM events.
- Карта/глобус; группировка узлов; репутация (offline + URL feeds); аномалии (scans, beaconing, lateral и др.); hunts / investigate.
- Стек: React 19 + TypeScript + Vite (SPA), Go backend, ClickHouse; лицензия Apache 2.0; бесплатный публичный релиз на GitHub.
- Dozzle (`/dozzle/`) — коробочное внешнее решение; **не трогать** в дизайн/продуктовой работе Impeccable.
- Вымышленные/синтетические данные допустимы для презентаций, демо и тестирования.

Undecided / open:
- Жёсткий числовой a11y-стандарт (AA/AAA) не зафиксирован; улучшение интерфейса и доступности приветствуется, варианты можно предлагать.

## Brand Commitments

- Каноническое имя продукта всегда на русском: **ГеоАтлас** (английский GeoAtlas — только там, где уже есть i18n-заготовка, не как замена бренда в RU UI).
- Голос интерфейса: русский, человеческий, понятный оператору. Формулировки можно менять, смысл и ясность для человека обязательны; избегать лишнего английского жаргона в пользовательском copy (ориентир — существующий glossary).
- Официальная иконка бренда — одна: логотип слева сверху перед надписью «ГеоАтлас» (`/logo.png` в shell/login). Остальные иконки/favicon можно менять.

## Evidence on Hand

- Документация и контракт: `README.md`, `docs/`, `openapi.yaml`.
- UI copy / glossary: `frontend/src/i18n/`, `frontend/src/lib/glossary.ts`.
- Скрин/обзор карты в README: `docs/images/map-overview.png` (проверять наличие в checkout).
- Не выдумывать: реальные клиентские кейсы, пресс, бенчмарки производительности или чужие «proof»-логотипы как подтверждение успеха продукта — если их нет в репо/от пользователя.

## Product Principles

1. Карта — центр рабочего места оператора; разбор и сигналы усиливают карту, а не уводят с неё.
2. Self-hosted appliance: честно про границы (один хост, без HA/cloud control plane).
3. Ясный русский операторский язык важнее «красивого» англицизма.
4. Бренд-марку (логотип у названия) сохранять; остальной chrome можно улучшать.
5. Коробку Dozzle не кастомизировать; синтетика для демо/тестов — норма.
