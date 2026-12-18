---
name: Nya Anime
description: Личный компаньон по аниме — японский швейцарский плакат с мягкими зернистыми градиентами, тёмная и светлая тема.
colors:
  # Статусы и действие — общие для обеих тем
  vermilion: "#ff6a3d"
  vermilion-hover: "#ff8360"
  status-watching: "#ff6a3d"
  status-planned: "#6aa8ff"
  status-completed: "#43c98a"
  status-paused: "#eec247"
  status-dropped: "#f0707d"
  ink: "#101216"
  # Тёмная тема (по умолчанию): почти чёрная бумага
  dark-paper: "#0c0d10"
  dark-card: "#15171b"
  dark-card-hover: "#1b1e23"
  dark-raised: "#20232a"
  dark-glow-base: "#121419"
  dark-line: "#24282f"
  dark-line-strong: "#343a44"
  dark-selected: "#4a5260"
  dark-text: "#eceef0"
  dark-text-2: "#d0d4d9"
  dark-muted: "#a5abb4"
  dark-muted-2: "#b9bec6"
  dark-faint: "#8c929c"
  dark-accent-text: "#ff8a66"
  dark-accent-pale: "#ffc2ad"
  dark-data: "#8f9bb0"
  # Светлая тема: холодная серая бумага
  light-paper: "#eceef1"
  light-card: "#f7f8f9"
  light-raised: "#ffffff"
  light-glow-base: "#f4f5f7"
  light-line: "#d8dbe0"
  light-line-strong: "#c3c8cf"
  light-selected: "#8d95a1"
  light-text: "#121418"
  light-text-2: "#2a2e35"
  light-muted: "#535a64"
  light-muted-2: "#444a53"
  light-faint: "#616872"
  light-accent-text: "#d8431a"
  light-accent-pale: "#b8350f"
  light-green-text: "#15824f"
  light-yellow-text: "#8a6a00"
  light-red-text: "#c23a48"
  light-data: "#6f7b8f"
  # Тройки градиентов (glowStyle, выбор по id тайтла)
  glow-ember: "#ff4fa3"
  glow-violet: "#7a6cff"
  glow-cobalt: "#3a6bff"
  glow-cyan: "#3fd1ff"
  glow-lilac: "#9d7bff"
  glow-apricot: "#ff9f43"
  glow-coral: "#ff5e62"
  glow-butter: "#ffd36e"
  glow-mint: "#2fcf9a"
  glow-sky: "#3fa9ff"
  glow-lime: "#e7f06b"
  glow-iris: "#8a5cff"
  glow-salmon: "#ff7a59"
  glow-honey: "#ffc56e"
  glow-periwinkle: "#5f8bff"
typography:
  numeral:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "104px"
    fontWeight: 800
    lineHeight: 0.85
    letterSpacing: "-0.05em"
    fontFeature: "tnum"
  display:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "52px"
    fontWeight: 750
    lineHeight: 1.04
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 750
    lineHeight: 1.04
    letterSpacing: "-0.03em"
  page-title:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  stat:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  shelf-title:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  lead:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  label:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 550
    lineHeight: 1.3
  meta:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.3
  sticker:
    fontFamily: "Golos Text, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: 1
rounded:
  hair: "2px"
  tag: "4px"
  seg: "6px"
  ctl: "8px"
  row: "10px"
  card: "14px"
spacing:
  xs: "8px"
  sm: "14px"
  md: "18px"
  lg: "32px"
  xl: "44px"
  gutter: "40px"
components:
  button-primary:
    backgroundColor: "{colors.vermilion}"
    textColor: "{colors.ink}"
    rounded: "{rounded.ctl}"
    height: "40px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.vermilion-hover}"
  button-primary-lg:
    backgroundColor: "{colors.vermilion}"
    textColor: "{colors.ink}"
    rounded: "{rounded.ctl}"
    height: "46px"
    padding: "0 22px"
  button-secondary:
    backgroundColor: "{colors.dark-card-hover}"
    textColor: "{colors.dark-text}"
    rounded: "{rounded.ctl}"
    height: "40px"
    padding: "0 16px"
  sticker-watching:
    backgroundColor: "{colors.status-watching}"
    textColor: "{colors.ink}"
    typography: "{typography.sticker}"
    rounded: "{rounded.tag}"
    height: "22px"
    padding: "0 7px"
  sticker-planned:
    backgroundColor: "{colors.status-planned}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tag}"
    height: "22px"
  sticker-completed:
    backgroundColor: "{colors.status-completed}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tag}"
    height: "22px"
  sticker-paused:
    backgroundColor: "{colors.status-paused}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tag}"
    height: "22px"
  sticker-dropped:
    backgroundColor: "{colors.status-dropped}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tag}"
    height: "22px"
  glow-panel:
    backgroundColor: "{colors.dark-glow-base}"
    rounded: "{rounded.card}"
    padding: "32px"
  card:
    backgroundColor: "{colors.dark-card}"
    rounded: "{rounded.card}"
    padding: "22px"
  input:
    backgroundColor: "{colors.dark-paper}"
    textColor: "{colors.dark-text}"
    rounded: "{rounded.ctl}"
    height: "40px"
    padding: "0 12px"
  subnav-tab:
    textColor: "{colors.dark-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.ctl}"
    height: "30px"
    padding: "0 12px"
---

# Design System: Nya Anime

## Overview

**Creative North Star: "The Grain Poster"**

Каждый экран — японский швейцарский плакат о собственном просмотре: строгая сетка, крупный гротеск, тяжёлые цифры и одно мягкое цветовое поле с плёночным зерном. Поле — подпись тайтла: три цвета выбираются по id аниме, поэтому у «Охотника х Охотника» всегда своя заря, а у «Фрирен» — своя. Всё остальное — бумага, волосяные линейки и текст.

Мир двухтемный по желанию владельца. Тёмная тема (по умолчанию, `data-theme="dark"` на `<html>`) — почти чёрная бумага, градиент светится изнутри. Светлая — холодная серая бумага, тот же градиент становится пастелью, а зерно ложится через `multiply`. Переключатель — иконка солнца/луны в шапке, выбор хранится в `localStorage.theme` и применяется до первой отрисовки.

Структура — четыре раздела с вкладками внутри (Смотрю / Найти / Неделя / Люди) плюс Главная. Главная устроена как у большинства аниме-сайтов (ряды постеров), но всегда начинается с тайтла, который смотрел последним: огромный номер серии и одна кнопка до следующей.

Отвергнутые направления (не возвращать): неон, манга, мягкая лаванда; клон AniLiberty/Yummy с размытым постером на фоне; сланцевый мир «Ночная прокатная стойка» (Night Rental Counter) — отклонён 18.12.2026 за структуру.

**Key Characteristics:**
- Один зернистый градиент на экран-блок, цвет по id тайтла.
- Волосяная линейка над каждой полкой вместо рамок-карточек.
- Цифры — главный шрифтовой жест: 104px номер серии, табличные цифры везде.
- Киноварь — единственный цвет действия; пять статусов живут только на стикерах.
- Тени только у всплывающих слоёв; поверхность плоская.

## Colors

Нейтральная бумага двух температур, одно действие (киноварь) и пять статусных стикеров; вся остальная хроматика — внутри зернистых полей.

### Primary
- **Киноварь** (#ff6a3d): кнопка `.btn.primary` («Смотреть N-ю», «Создать аккаунт»), фокус-обводка, `accent-color`, курсор, полоска прогресса на постере, стикер «Смотрю». Текст на ней — тушь (#101216). Наведение — #ff8360.
- **Киноварь для текста**: на тёмной бумаге ссылки #ff8a66, наведение/акцентный текст #ffc2ad; на светлой — #d8431a и #b8350f (затемнены ради 4.5:1).

### Secondary
- **Статусные стикеры**: Смотрю #ff6a3d, В планах #6aa8ff, Просмотрено #43c98a, На паузе #eec247, Брошено #f0707d. Одинаковы в обеих темах, текст на них всегда тушь. В светлой теме текстовые варианты статусов темнее: зелёный #15824f, жёлтый #8a6a00, красный #c23a48.

### Tertiary
- **Градиентные тройки** (`GLOWS` в `src/components/ui.tsx`): заря (#ff6a3d / #ff4fa3 / #7a6cff), кобальт (#3a6bff / #3fd1ff / #9d7bff), закат (#ff9f43 / #ff5e62 / #ffd36e), мята (#2fcf9a / #3fa9ff / #e7f06b), фуксия (#ff4fa3 / #8a5cff / #3fd1ff), абрикос (#ff7a59 / #ffc56e / #5f8bff). Только внутри `.glow` и в логотипе; никогда как цвет текста или кнопки.

### Neutral
- **Тёмная бумага** (#0c0d10) — фон и шапка; карточка #15171b, наведение #1b1e23, всплывающие слои #20232a, база градиента #121419.
- **Тёмные линии**: #24282f (волосяная), #343a44 (контролы), #4a5260 (выбранное).
- **Тёмный текст**: #eceef0 основной, #d0d4d9 вторичный, #a5abb4 приглушённый, #8c929c самый тихий; данные/прогресс #8f9bb0.
- **Светлая бумага** (#eceef1); карточка #f7f8f9, всплывающие #ffffff, база градиента #f4f5f7; линии #d8dbe0 / #c3c8cf / #8d95a1; текст #121418, #2a2e35, #535a64, #616872; данные #6f7b8f.

### Named Rules
**The One Action Rule.** Киноварь — только для главного действия и фокуса; на экране не больше одной залитой киноварью кнопки на блок.

**The Sticker Rule.** Пять статусных цветов появляются только как заливка стикера (22px, радиус 4px, текст тушью) или выбранного пункта статуса в трекере — не как рамки или фон секций. Текстом статусные оттенки идут только для ошибок и предупреждений (`.err`, пропуск филлеров в гайде), через `--green/--yellow/--red`, которые в светлой теме затемнены.

**The Field Is The Title Rule.** Цвет градиента определяется `glowStyle(id)`; тот же тайтл всегда получает то же поле, а произвольные градиенты вне `.glow` запрещены.

## Typography

**Шрифт:** Golos Text (собственные woff2-подмножества: кириллица и латиница, оси веса 400–900), запасные `system-ui, -apple-system, 'Segoe UI', sans-serif`. Гротеск с ровным ритмом и тяжёлыми цифрами; табличные цифры включены на `body`.

### Hierarchy
- **Numeral** (800, 104px, высота строки 0.85, трекинг −0.05em): номер текущей серии в панели «Последний тайтл»; рядом подпись 18px «из N серий».
- **Display** (750, 52px, 1.04, −0.03em): заголовок гостевой главной «Где ты остановился и что смотреть дальше».
- **Headline** (750, 40px, 1.04, −0.03em): название тайтла в панели `.feature`, пустое состояние «Сейчас ничего не смотришь».
- **Page title** (700, 30px, 1.1, −0.02em): `.h1` на внутренних страницах.
- **Stat** (700, 28px): крупные числа в строках и заглушка постера.
- **Shelf title** (700, 22px, −0.02em): заголовки полок («Недавно смотрел», «Новые серии на неделе», «Топ-100», «Из планов»); `.h2` 21px и `.h3` 17px на внутренних страницах.
- **Lead** (400, 18px): вводный абзац гостевой главной, подпись к номеру серии.
- **Body** (400, 15px, 1.5): основной текст, поля ввода, навигация разделов.
- **Label** (550–650, 14px): вкладки подраздела, ссылки полок, подписи полей, заголовок колонки «Скоро выйдут у тебя».
- **Meta** (400, 13px): мета под постером, подписи; **Sticker** (700, 12px) — стикеры и тёмные бирки на постере.

Промежуточные значения 14.5px / 13.5px / 15.5px используются кнопками и названиями плиток — это подстройки внутри ступеней Body/Label, а не отдельные роли.

### Named Rules
**The Heavy Numeral Rule.** Самое крупное на экране — число (серия, ранг, счётчик), а не слоган; заголовки идут шагом ниже.

## Layout

- Только десктоп: `min-width: 1200px`; контейнер `.wrap` максимум 1280px с полями 40px; `main` — отступ 28px сверху, 64px снизу.
- Шапка 64px, липкая, с полупрозрачной бумагой и `backdrop-filter: blur(14px)`; под ней полоса вкладок раздела 44px (только если в разделе больше одной вкладки).
- Главная — колонка `.home` с шагом 44px между блоками. Первый блок — `.feature`: сетка 240px / гибкая / 300px, внутренний отступ 32px, промежутки 32px, минимум 380px высоты. Правая колонка отделена волосяной линией (текст 16% прозрачности) и отступом 24px.
- Полки: `.shelf` с шагом 16px; заголовок с линейкой сверху и 14px воздуха; ряды постеров — `.grid6` (6 колонок, 18px), плотнее — `.grid4` (4 колонки, 14px).
- Ритм отступов: 8 / 14 / 18 / 32 / 44px; внутри карточек 22px.

## Elevation & Depth

Поверхность плоская: карточки, полки и панели различаются тоном бумаги и волосяной линией, а не тенью. Глубина внутри панели создаётся размытым градиентом и зерном.

**Shadow Vocabulary**
- `--shadow-pop` тёмная: `0 18px 40px #000000b3, 0 2px 6px #00000080`; светлая: `0 18px 40px #1012162e, 0 2px 6px #1012161a` — только поиск, меню аккаунта, модалка, тост, плашка «вернулся с просмотра».
- Постер в `.feature`: `0 20px 40px #00000040` — единственная тень внутри страницы, приподнимает постер над градиентом.

### Named Rules
**The Grain Rule.** Зерно — сознательная подпись мира, о которой попросил владелец: SVG `feTurbulence` (fractalNoise, baseFrequency .9, 3 октавы), встроенный data URI в `--grain`. Оно лежит поверх каждой `.glow` (непрозрачность 0.22 + `overlay` в тёмной, 0.32 + `multiply` в светлой), на знаке логотипа (0.5) и тонко на всей странице через `body::before` (0.05 / 0.045). Растровые текстуры и сторонние файлы шума не используются.

**The Flat Paper Rule.** Тень получают только слои, которые всплывают над страницей; карточки и полки остаются плоскими.

## Shapes

- Радиусы: 2px — полоски прогресса, точки статуса; 4px — стикеры, чипы, `kbd`, мини-постеры; 6px — сегменты внутри `.seg`; 8px — кнопки, поля, вкладки, постеры, аватар; 10px — строки списков (`--r-row`, трек плеера); 14px — панели, карточки, модалки, всплывающие меню.
- Знак логотипа и переключатель-ползунок — круги; больше кругов нет.
- Постеры всегда 2:3, обрезаются `object-fit: cover`.
- Границы — 1px; пунктир только у пустого состояния `.empty.dashed`.

## Components

### Buttons
Плотные прямоугольники с радиусом 8px. Основная — заливка киноварью, текст тушью, вес 700; вторичная — тон карточки с линией #343a44; призрачная — прозрачная. Размеры: 28 / 34 / 40 / 46px. Наведение меняет тон, нажатие сдвигает на 1px, отключённая — 45% прозрачности. Фокус — обводка 2px киноварью с отступом 2px.

### Status Stickers
`StatusChip` выводит `.sticker.s-{status}`: 22px, отступ 0 7px, 12px/700, радиус 4px, текст тушью, у «Смотрю» хвост серии жирным («Смотрю 23/148»). Состояние серии (`TONE`: ok / news / wait) — контурный стикер киноварью или нейтральный.

### Chips & Tags
Нейтральные чипы 26px на `--pill-2` для фактов; `tag-dark` 22px (полупрозрачная тушь) поверх постера для ранга, оценки, времени выхода.

### Cards & Tiles
`.card` — тон карточки, линия, 14px. Плитка постера `.tile`: коробка 8px с внутренней линией, стикеры по углам 8px, полоска прогресса 4px киноварью у низа, название 14.5px/600 (наведение — бледная киноварь), мета 13px.

### Glow Panel (Signature)
`.glow` — база темы, линия, 14px, `isolation: isolate`. `::before` — три радиальных градиента из `--g1/--g2/--g3`, раздутые на 20% за края, размытые на 30px, прозрачность 0.75 (тёмная) / 0.5 (светлая). `::after` — зерно. Используется в `.feature` (последний тайтл: постер, стикеры, название 40px, номер 104px, прогресс или полоса арок, «Смотреть N-ю» + «+1 серия», колонка «Скоро выйдут у тебя») и в пустых/гостевых состояниях главной.

### Continue Card
`.cont` в полке «Недавно смотрел»: постер со стикером серии и прогрессом, название, стикер состояния, две кнопки 34px — «Смотреть» (основная) и «+1».

### Navigation
Шапка: знак-градиент 26px с зерном + «Nya Anime»; Главная и четыре раздела (Смотрю / Найти / Неделя / Люди) — 15px/550, активный 650 с линией 2px цвета текста у нижней кромки; поиск 230px с подсказкой `/`; переключатель темы (иконка-кнопка 34px); аватар 34px. Вкладки раздела — 30px, 14px/550, радиус 8px, активная на `--pill-2`.

### Inputs
Поле 40px на цвете бумаги, линия #343a44, радиус 8px; фокус меняет линию на киноварь. Подписи 14px/600.

## Do's and Don'ts

### Do:
- **Do** начинать главную с последнего просмотренного тайтла в `.glow.feature` с номером серии 104px.
- **Do** брать цвета градиента только из `glowStyle(id)` и накрывать каждое поле зерном из `--grain`.
- **Do** ставить волосяную линейку (1px `--line`) над заголовком каждой полки.
- **Do** проверять обе темы: текст не ниже 4.5:1 и на #0c0d10, и на #eceef1.
- **Do** держать статусы на стикерах 22px с текстом тушью (#101216).

### Don't:
- **Don't** возвращать сланцевый мир «прокатной стойки», лавандовый клон или размытый постер на фоне.
- **Don't** заливать киноварью больше одной кнопки в блоке и красить статусными цветами рамки, фоны секций или заголовки.
- **Don't** вешать тени на карточки и полки; тень — только у всплывающих слоёв и постера в `.feature`.
- **Don't** подменять зерно растровыми текстурами или убирать его ради «чистоты» — это подпись мира.
- **Don't** добавлять баннеры, новости, маскотов, сезонные украшения и десятипунктовое меню: разделов четыре.
