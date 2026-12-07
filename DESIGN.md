---
name: ГеоАтлас
description: Сдержанный инструментальный UI оператора SOC вокруг карты трафика МСЭ.
colors:
  accent: "#6b8fb8"
  accent-light: "#3b6ea5"
  on-accent: "#131209"
  on-accent-light: "#ffffff"
  bg: "#131209"
  panel: "#181818"
  panel-2: "#1f1f1f"
  panel-3: "#272727"
  border: "#313131"
  border-strong: "#3d3d3d"
  text: "#e8e8e8"
  text-dim: "#9b9b9b"
  text-muted: "#858585"
  allow: "#3fb950"
  block: "#f85149"
  warn: "#d29922"
  bg-light: "#f4f4f4"
  panel-light: "#ffffff"
  text-light: "#111111"
typography:
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: "28px"
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: "20px"
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
  mono:
    fontFamily: "'Geist Mono', ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
rounded:
  field: "4px"
  ctrl: "6px"
  control: "8px"
  panel-lg: "12px"
  auth-card: "16px"
  pill: "999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "24px"
  6: "32px"
  7: "40px"
  8: "48px"
components:
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    typography: "{typography.body}"
  button-quiet-hover:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.text}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-dim}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  button-danger:
    backgroundColor: "color-mix(in srgb, #f85149 12%, transparent)"
    textColor: "{colors.block}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  field:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.field}"
    padding: "8px 12px"
    typography: "{typography.body}"
  card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "16px"
  side-nav-active:
    backgroundColor: "color-mix(in srgb, #6b8fb8 14%, #1f1f1f)"
    textColor: "{colors.text}"
    rounded: "{rounded.ctrl}"
    padding: "8px"
---

# Design System: ГеоАтлас

## Overview

**Creative North Star: "Картографический стол"**

ГеоАтлас — рабочая поверхность оператора SOC: карта трафика МСЭ в центре, а chrome, панели и статусы — инструменты вокруг неё. Система сдержанная, информативная, инструментальная и удобная: плотность ради сканирования, без маркетингового блеска и без неонового «SOC-дашборда».

Визуальный каркас — Hallmark modern-minimal (Wave 1 freeze): самохостный Geist, soft snap-палитра, тёмная тема по умолчанию и светлая через `data-theme="light"`. Бренд живёт в точных деталях: приглушённый акцент, логотип слева от названия «ГеоАтлас», статус через цвет и левый бордер, не через декоративные точки.

Антиреференсы: неоновые SOC-дашборды, SaaS-маркетинг, пурпурные градиенты, вложенные карточки ради карточек, кастомизация коробочного Dozzle.

**Key Characteristics:**
- Карта — центр; UI обслуживает разбор, а не конкурирует за внимание
- Тональные слои панелей + 1px бордеры; тени sparingly у плавающего chrome
- Один бренд-акцент + три статусных цвета (Разрешено / Блок / Внимание)
- Радиусы по роли: поле 4px, tool 6px, кнопка/карта 8px
- Русский человеческий copy; dense 12/14 type scale

## Colors

Палитра — ночной инструментальный графит с одним приглушённым SOC-синим акцентом и тремя статусными голосами для карты и алертов. Нормативные hex — тёмная тема (`:root`); светлая переопределяет те же токены.

### Primary
- **Приглушённый SOC-синий** (`#6b8fb8` dark / `#3b6ea5` light): бренд-акцент — фокус, primary-кнопки, активная навигация, кольца `:focus-visible`. Насыщенность намеренно сдержана; на экране занимает малую долю площади.
- **On-accent** (`#131209` dark / `#ffffff` light): текст/иконка на заливке акцента.

### Secondary
Omit as a second brand accent. Status colors below are semantic, not brand secondary.

### Neutral
- **Ночной инструментальный графит — фон** (`#131209`): canvas приложения и карта-база.
- **Панель** (`#181818` → `#1f1f1f` → `#272727`): ступенчатые поверхности shell, карточек, hover.
- **Бордеры** (`#313131` / `#3d3d3d`): разделители и quiet-кнопки вместо теней.
- **Текст** (`#e8e8e8` / dim `#9b9b9b` / muted `#858585`): иерархия чтения; muted ≥ ~4.5:1 на panel/bg.
- **Светлая тема** (`bg #f4f4f4`, `panel #ffffff`, `text #111111`): те же роли, более мягкие тени.

### Status (Разрешено / Блок / Внимание)
- **Разрешено** (`#3fb950` dark / `#1a7f37` light): allow-дуги, ok, status-on.
- **Блок** (`#f85149` dark / `#cf222e` light): block-дуги, danger, ошибки.
- **Внимание** (`#d29922` dark / `#7a5200` light): warn, репутация, orange-сигналы.

Tint-поверхности строятся через `color-mix` от статусных/акцента (`--danger-bg`, `--accent-bg`, …), не отдельными «декоративными» заливками.

### Named Rules
**The One Accent Rule.** Единственный бренд-цвет UI — `--accent`. Всё остальное цветное — статус Разрешено / Блок / Внимание или нейтральный графит.

**The Border-Not-Dot Rule.** Статус и health передаются левым бордером / цветом текста или заливки, не декоративными точками-индикаторами.

## Typography

**Display Font:** Geist (self-host variable 100–700; fallback `ui-sans-serif, system-ui, sans-serif`)  
**Body Font:** Geist  
**Label/Mono Font:** Geist Mono (`ui-monospace, monospace`) для IP, чисел, табличных значений (`tabular-nums`)

**Character:** нейтральный современный гротеск без «editorial»-контраста; плотность и ясность важнее характера буквы. Шкала UI snap к 12/14 (избегать случайных 13px вне map-search exception).

### Hierarchy
- **Title / page h1** (600, 20px / 28px, tracking −0.01em): заголовки admin-страниц.
- **Auth brand** (600, 30px / 1.15, tracking −0.025em): имя продукта на login — редкий крупный акцент.
- **Headline / shell** (600, 14px / 20px): topbar, sidebar brand, card h2, modal h3.
- **Body** (400, 14px / 1.45): основной текст и quiet-кнопки (кнопки 500–600).
- **Label** (500–600, 12px / 16px; section labels tracking 0.04em): секции навигации, badges, table headers.
- **Field hint** (11px, `--text-dim`): подписи полей.
- **Mono / table** (Geist Mono / 12px density): таблицы, код-подобные значения.
- **Stat value** (700, 18px): числовые summary.

### Named Rules
**The 12/14 Snap Rule.** Основная UI-типографика держится на 12px и 14px. Исключения — осознанные (auth brand, stats, map overlay), не «почти 13».

## Layout

Shell — CSS grid: сайдбар `--sidebar-w-open` (240px) / collapsed (60px) + основная колонка; высота topbar `--topbar-h` (52px). Admin content padding `--space-5` (24px), внутренний max-width 1200px (`.narrow` 960px). Карта — full-bleed в `.main` с плавающим chrome и detail-drawer `--detail-w` (380px).

Ритм spacing: `--space-1…8` = 4 / 8 / 12 / 16 / 24 / 32 / 40 / 48px. Плотность таблиц через `--density-*` (row pad 8px; dense 4×8).

Breakpoints наблюдаемые: ~860px (admin topbar/settings), ~640px (map layers), ~1100/700px (system monitor). Auth — центрированная карточка max-width 380–400px.

Page scoping: `body.page-map | body.page-admin | body.page-auth`.

### Named Rules
**The Map-First Shell Rule.** На map-странице chrome полупрозрачный и вторичный; на admin — тональный shell с читаемым content column. Не превращать карту в карточку внутри отступов.

## Elevation & Depth

Глубина в основном **тональная**: ступени `--bg` → `--panel` → `--panel-2` → `--panel-3` плюс 1px бордер. Карточки и модалки часто без тени. Тени — ответ состояния / плавающий chrome (меню, map dock, toast, auth card, modal когда нужен lift).

### Shadow Vocabulary
- **sm** (`0 1px 2px` tinted): лёгкий lift (mode switch, auth).
- **default** (`0 4px 16px`): dropdowns, detail, toast.
- **menu** (`0 8px 24px`): map docks, flyouts.
- **modal** (`0 18px 48px`): крупные оверлеи / auth strong lift.

Glass: `--floating-bg` + `backdrop-filter` blur на map dock / admin topbar; уважать `prefers-reduced-transparency`.

### Named Rules
**The Flat-By-Default Rule.** Поверхности в покое плоские. Тень появляется у меню, dock, modal и других «поднятых» слоёв — не у каждой карточки списка.

## Shapes

Форма по роли контрола, не единый «rounded-lg everywhere»:
- **Field inset** — 4px (inputs, search, badges).
- **Tool / ctrl** — 6px (side-btn, map tool, toast).
- **Control / card** — 8px (`.btn`, `.card`, menus, map docks).
- **Larger panels** — 10–12px (detail hero, overlays); auth card 16px.
- **Pills** — 999px для filter chips; container/health status предпочитает left-border chip, не обязательно pill.
- **Square exception:** `.container-chip` — радиус 0, статус только бордером.

### Named Rules
**The Role Radius Rule.** Поле 4 · tool 6 · кнопка/карта 8. Не смешивать радиусы внутри одной роли.

## Components

### Buttons
Сдержанные и ролевые. База — quiet (прозрачный фон, `border-strong`, radius 8px, pad 8×12, 14px/500). Primary — заливка `--accent` / `--on-accent`, weight 600, hover `brightness(1.06)`. Ghost — без бордера, dim text. Danger — tint + `--red`. Active: `scale(0.98)`. Disabled: opacity 0.5. Map tool-кнопки плотнее (6px radius, 12px type, min-height 28px).

### Cards / Containers
`.card`: `--panel`, 1px `--border`, radius 8px, pad 16px, без обязательной тени. Tables в `.table-wrap` с тем же языком. Status/health — left border accent.

### Inputs / Fields
Admin fields: fill `--panel`, border, radius 4px, pad 8×12; focus — `border-color: accent` (outline none на поле; глобальный `:focus-visible` ring 2px accent / offset 2px для кнопок и ссылок). Ctrl/select tool: `--panel-2`, radius 6px. Auth inputs крупнее (16px type, radius 8px) под touch/login.

### Navigation
Sidebar: `--panel`, active item — accent tint на `--panel-2` + accent icon; collapsed — icon-only. Topbar admin — glass panel; map topbar — transparent over map. Command palette: overlay, dialog ~560px, 14px items / 12px groups.

### Chips / Badges
Badges 12px/600, radius 4px. Map filter chips — pills. Status pills — left 3px status border. Не вводить цветные dot-индикаторы вместо бордера.

### Map chrome (signature)
Floating docks: `--floating-bg`, blur, `--shadow-menu`, radius 8px. Arcs: allow muted green vs sharp block/rep/mono; nodes quieter cool grey (`--map-node-rgb`), не неоновые диски. Detail drawer slide-in 380px.

### Named Rules
**The Quiet Default Rule.** Если роль кнопки не primary/danger/status — это quiet. Primary не размножать на экране.

## Do's and Don'ts

### Do:
- **Do** держать карту визуальным центром; chrome вторичен и считывается за секунду.
- **Do** использовать `--accent` точечно (focus, primary, active nav).
- **Do** кодировать статус как Разрешено / Блок / Внимание через `--green` / `--red` / `--orange` и left border.
- **Do** соблюдать Role Radius (4 / 6 / 8) и spacing scale `--space-*`.
- **Do** сохранять логотип слева от «ГеоАтлас»; писать русский понятный copy.
- **Do** уважать `prefers-reduced-motion` и contrast overrides уже заложенные в токенах.

### Don't:
- **Don't** добавлять второй бренд-акцент, неон, purple gradients или декоративные glow ради «оживления».
- **Don't** ставить status-dots вместо border-accent паттерна.
- **Don't** вешать `--shadow` на каждую карточку списка.
- **Don't** кастомизировать Dozzle или подменять официальный logo mark у названия.
- **Don't** ломать 12/14 type snap без причины и не раздувать auth/marketing-паттерны внутрь operator shell.
