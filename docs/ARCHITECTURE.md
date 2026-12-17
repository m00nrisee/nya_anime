# Nya Anime — устройство проекта

Этот файл для людей и ИИ-ассистентов, которые впервые видят проект: что это, из чего состоит,
как течёт логика и какие правила нельзя нарушать. Код комментирован по-русски, интерфейс тоже на русском.

## 1. Что это

Личный помощник по аниме со встроенным плеером и автоматическим трекингом просмотра.
На странице каждого тайтла (`/anime/:id`) доступен встроенный видеоплеер (через внешний embed-API
по `shikimoriId` / `malId`) с автоматическим сохранением текущей серии и таймкода, а также
запасная кнопка «Смотреть на Yummy Anime» на `https://ru.yummy-ani.me/catalog/item/{url}`.
Здесь «всё помнится»: история и трекер серий, личные топы, гайды по длинным тайтлам, календарь выхода,
еженедельный отчёт по анонсам, Telegram-бот и расширение для Chrome с панелью трекера на самом Yummy.

Только для компьютера (десктоп), без PWA и мобильной вёрстки. Регистрация открытая, первый
зарегистрированный становится админом. Часовой пояс владельца — Ташкент (UTC+5).

### Жёсткие правила продукта
- **Никакого хентая и эротики**: жанр Yummy с id 100 («Эротика») и «Хентай» отфильтрованы везде (`worker/lib/yani.ts`, `isBanned`).
- **Никакого хранения видеофайлов на нашей стороне**: видео воспроизводится только через внешний embed-плеер (`iframe`) по `shikimoriId` / `malId`, постеры хотлинкуются с API.
- Секреты (токены бота, ключи ИИ, токен плеера) только через `wrangler secret put`, никогда в коде и в git.

## 2. Стек и развёртывание

| Часть | Технология |
|---|---|
| Сервер | Cloudflare Workers, TypeScript (`worker/`) |
| База | Cloudflare D1 (SQLite), миграции в `migrations/` |
| ИИ | Claude → Gemini → Workers AI (Llama 3.3 70B), по наличию ключей |
| Фронт | React 19 + Vite + react-router-dom 7 + TypeScript (`src/`) |
| Общие типы | `shared/types.ts` (импортируют и фронт, и Worker) |
| Бот | Telegram Bot API, вебхук `/tg/webhook` |
| Расширение | Chrome Manifest V3 (`extension/`) |

Один Worker отдаёт и API, и собранный фронт (`wrangler.jsonc`): статика из `./dist`, SPA-fallback,
`run_worker_first` для `/api/*` и `/tg/*`. Привязки: `DB` (D1 `nya`), `AI` (Workers AI).

Кроны:
- `*/30 * * * *` → `checkEpisodes` (новые серии → уведомления в Telegram);
- `0 4 * * 1` → `weeklyReports` (понедельник 9:00 по Ташкенту, отчёт по анонсам).

Переменные: `SITE_URL`, `AI_DAILY_LIMIT` (30 запросов ИИ в день на пользователя).
Секреты: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL` (необяз.), `ANTHROPIC_API_KEY` (необяз.), `KODIK_TOKEN` (необяз., токен API embed-плеера).
Только для локальной разработки (`.dev.vars`, не в git): `YANI_BASE` (прокси к API Yummy), `TG_BASE` (поддельный Telegram).

Команды (`package.json`):
- `npm run dev` — Vite на 5173 (проксирует `/api` на 8787); `npm run dev:api` — `wrangler dev` на 8787;
- `npm run build` — упаковка расширения в `public/nya-extension.zip`, `tsc -b`, `vite build`;
- `npm run db:migrate` / `db:migrate:local` — миграции D1;
- `npm run deploy` — сборка и `wrangler deploy`;
- `npm run context` — собрать весь проект в один файл для ИИ (`nya-anime-context.md`; данные владельца — только начало).

Подробная инструкция по деплою: `docs/DEPLOY.md`.

## 3. Карта файлов

```
wrangler.jsonc            конфиг Worker: D1, AI, кроны, статика
migrations/               схема D1 (0001 init, 0002 id сообщения отчёта, 0003 токен расширения)
shared/types.ts           общие типы: Status, AnimeCard, AnimeFull, Entry, Top, Guide, Report…
worker/
  index.ts                точка входа: fetch (статика, CSRF, CORS расширения, роутер), scheduled (кроны),
                          checkEpisodes, weeklyReports
  routes.ts               ВСЕ HTTP-маршруты API (см. раздел 6)
  env.ts                  тип Env (привязки, переменные, секреты)
  seed.ts                 загрузка архива владельца (просмотренное из Топ-100, архивные топы)
  data/                   top100.json (личный Топ-100 с «крючками»), personal-tops.json, guides.json
  lib/
    http.ts               Router, json(), body(), HttpError, now()
    auth.ts               PBKDF2-пароли, сессии (кука nya_s), токен расширения (SHA-256)
    yani.ts               клиент API Yummy (api.yani.tv): getAnime, search, catalog, schedule,
                          recommendations, GENRES, фильтр запрещённых жанров, кэш
    entries.ts            трекер: getEntry, listEntries, upsertEntry (вся логика статусов/серий)
    ai.ts                 askAI (Claude→Gemini→Workers AI), квота, разбор запроса в правила,
                          вкус пользователя, подбор кандидатов, сборка топа, промпт для Claude
    guide.ts              гайды: порядок просмотра, филлеры и арки (Jikan/MyAnimeList + ИИ), кэш в D1
    report.ts             отчёт недели: анонсы с Yummy, сборка под вкус пользователя, ключ недели
    telegram.ts           Bot API: tg(), карточки, уведомления о сериях, команды, callback-кнопки
    notify.ts             отчёт в боте одной карточкой-каруселью (editMessageMedia)
    titles.ts             baseTitle — название без номера сезона (для группировки)
src/
  main.tsx, App.tsx       вход, роутер, ленивые страницы, гард Private
  styles.css              вся дизайн-система (CSS-переменные, тёмная тема «2++»)
  lib/api.ts              fetch-обёртка (ApiError), qs()
  lib/auth.tsx            AuthProvider / useAuth (GET /api/me)
  lib/entry.ts            epState — «можно смотреть N-ю», «N новых», тон подсказки
  lib/format.ts           склонения, даты
  components/
    ui.tsx                иконки I, Poster, Ambient, Switch, Skeleton, Toast, Modal, useLoad, ErrorBox
    Header.tsx            навигация, поиск (клавиша /), меню пользователя
    AnimeTile.tsx         карточка тайтла в сетке
    Player.tsx            встроенный embed-плеер (iframe) с синхронизацией серии и таймкода по postMessage
    ArcBar.tsx            полоса арок/филлеров гайда
    WatchReturn.tsx       «Досмотрел N-ю?» при возврате с внешней ссылки Yummy
  pages/                  Home, Title, Catalog, Calendar, Top100, Tops, Tracker, Guides, Reports,
                          Settings, Login
extension/                расширение Chrome: content.js (панель на Yummy), background.js (запросы к API),
                          options.html/js (адрес сайта + токен), manifest.json, icons/
scripts/
  dev-proxy.mjs           локальный прокси к api.yani.tv (для wrangler dev за корпоративным прокси)
  pack-extension.mjs      extension/ → public/nya-extension.zip (без зависимостей)
  pack-context.mjs        весь проект → один markdown-файл для ИИ
docs/                     DEPLOY (деплой), DECISIONS (решения владельца), PROGRESS (журнал), SPEC, этот файл
data/archive/             исходные данные владельца (CSV Топ-100, личные топы, гайды)
PRODUCT.md                продуктовое описание и голос интерфейса
```

## 4. База данных (D1)

| Таблица | Зачем | Ключевые поля |
|---|---|---|
| `users` | аккаунты | login, pass_hash/salt (PBKDF2 100k), role (admin/user), tg_chat_id, notify_episodes, notify_reports, ai_day/ai_used (квота ИИ), ext_token_hash |
| `sessions` | вход | token (кука `nya_s`, 60 дней), user_id, expires_at |
| `entries` | трекер | PK (user_id, anime_id); status, episode, score 1–10, drop_reason, notify; **копия карточки тайтла** (title, url, poster, episodes_total/aired, genres…), чтобы списки открывались без Yummy |
| `progress` | минута в серии (из плеера Yummy через расширение) | PK (user_id, anime_id, episode); pos, dur (секунды) |
| `watch_log` | история просмотра | user_id, anime_id, episode, minutes, at — для статистики и истории |
| `dismissed` | скрытое | kind = calendar / top / report |
| `tops` | личные топы | prompt, rules (JSON), items (JSON), source (ai/archive/manual) |
| `guides` | гайды, общие для всех | anime_id, data (JSON Guide), source, updated_at |
| `reports` | отчёт недели | UNIQUE(user_id, week «2026-W50»), data JSON, sent_at, tg_message_id |
| `decisions` | решения по анонсам | track / skip |
| `aired_seen` | сколько серий вышло при прошлой проверке | для уведомлений о новых сериях |

## 5. Внешние источники

- **Yummy Anime API** `https://api.yani.tv` (`worker/lib/yani.ts`) — основной источник метаданных тайтлов:
  карточки, поиск, каталог с фильтрами, расписание выхода, рекомендации. Ответы кэшируются (Cache API, TTL на запрос).
  Тайтл адресуется числовым `id` или строковым `url` (slug, тот же, что в адресе на сайте Yummy).
- **Embed Player API (Kodik)** `https://kodikapi.com/search` — получение ссылки на `iframe`-плеер и списка озвучек
  по `shikimoriId` или `malId` тайтла (если задан секрет `KODIK_TOKEN`). Ответы кэшируются в Cache API.
- **Jikan (MyAnimeList)** — названия серий и филлеры для гайдов (по `malId`), с ретраями на 429 и дедлайном 15 с.
- **ИИ** (`askAI`): если есть `ANTHROPIC_API_KEY` → Claude; иначе если `GEMINI_API_KEY` → Gemini (при ошибке откат на Workers AI);
  иначе Workers AI. Квота `AI_DAILY_LIMIT` в день; кончилась — топы собираются без ИИ (эвристики), а не ошибкой.
- **Telegram Bot API** (`tg()`, база `TG_BASE` или api.telegram.org).

## 6. API (все маршруты в `worker/routes.ts`)

Ответы JSON; ошибка — `{ error: "текст для человека" }` с кодом 4xx/5xx.
Защита: изменяющие запросы к `/api/*` с чужим `Origin` отклоняются (CSRF), кроме `/api/ext/*` (там нет кук, только токен).

- **Аккаунт:** `POST /api/auth/register|login|logout`, `GET|PUT /api/me` (имя, уведомления, пароль),
  `POST /api/me/telegram/code`, `DELETE /api/me/telegram`, `GET|POST|DELETE /api/me/ext-token`,
  `GET /api/me/export`, `POST /api/me/import` (весь аккаунт одним JSON).
- **Тайтлы и плеер:** `GET /api/genres`, `/api/anime/search?q=`, `/api/anime/catalog?…` (`hooks=1` — только тайтлы из Топ-100 с «крючками»),
  `/api/anime/:idOrUrl` (карточка + запись трекера + место в Топ-100), `GET /api/anime/:id/player` (ссылка и озвучки для embed-плеера), `/api/top100`.
- **Гайды:** `GET /api/anime/:id/guide`, `GET /api/guides`, `PUT /api/anime/:id/guide/arcs` (ручная правка арок).
- **Трекер:** `GET /api/entries?status=`, `PUT /api/entries/:id` (status, episode, score, dropReason, notify),
  `POST /api/entries/:id/plus` (+1 серия), `DELETE /api/entries/:id`, `GET /api/stats`, `GET /api/today`.
- **Календарь:** `GET /api/schedule`, `GET|POST /api/dismissed`, `DELETE /api/dismissed/:kind/:id`.
- **Топы:** `GET|POST /api/tops`, `PUT|DELETE /api/tops/:id`, `POST /api/tops/:id/drop` («не то»),
  `GET /api/taste`, `POST /api/tops/claude-prompt` (готовый промпт для claude.ai), `POST /api/tops/import-text` (вставить ответ Claude).
- **Отчёты:** `GET /api/reports`, `POST /api/reports/build`, `POST /api/reports/send`, `POST /api/decisions`.
- **Расширение (токен `Authorization: Bearer nya_…`, CORS `*`):** `GET /api/ext/me`, `GET /api/ext/list` (Смотрю/На паузе для попапа), `PUT /api/ext/progress` (минута в серии),
  `GET /api/ext/item/:url`, `POST /api/ext/item/:id/plus`, `PUT /api/ext/item/:id` (status, episode, score), `DELETE /api/ext/item/:id`.
- **Админ:** `POST /api/admin/seed`, `POST /api/admin/telegram/webhook`, `GET /api/admin/users`.
- **Бот:** `POST /tg/webhook` (проверка заголовка `X-Telegram-Bot-Api-Secret-Token`).

## 7. Ключевая логика

### Трекер и встроенный плеер (`worker/lib/entries.ts`, `src/components/Player.tsx`)
- Статусы: `watching` (Смотрю), `planned` (В планах), `completed` (Просмотрено), `paused` (На паузе), `dropped` (Брошено).
- Серия не больше общего числа и не меньше 0.
- Отметил последнюю серию вышедшего целиком тайтла → статус сам становится `completed`.
- `completed` с известным числом серий → серия = всего.
- Отметил серию у `planned`/`paused` → статус `watching`.
- Каждое +1 пишется в `watch_log` (минуты = длительность серии) — отсюда история и статистика.
- В записи хранится копия карточки тайтла; она обновляется, когда тайтл открывают на сайте или в расширении.
- **Синхронизация плеера (`Player.tsx`)**: слушает `window.postMessage` от `iframe` Kodik (`kodik_player_play`, `kodik_player_time_update`, `kodik_player_video_ended`, смена эпизода) и автоматически обновляет текущую серию, историю просмотра и сохранённый таймкод старта (`start_from`).

### Подсказки по сериям (`src/lib/entry.ts → epState`)
Для онгоингов: «N новых», «новая серия в четверг»; для вышедших целиком: «Можно смотреть N-ю».

### Личные топы (`worker/lib/ai.ts`)
1. Запрос («короткие, без романтики, как Фрирен») → `parseRules`: ИИ превращает его в правила
   (жанры да/нет, длина, год, похожие тайтлы); без ИИ — `parseRulesSimple` по ключевым словам.
2. `loadTaste`: что пользователь любит (высокие оценки, просмотренное), что бросил и почему, что скрыл.
3. `candidates`: каталог Yummy + рекомендации к любимым, минус просмотренное, скрытое, сиквелы без первой части, запрещённые жанры.
4. `score` + ИИ выбирает и объясняет «почему тебе» (`why`); без ИИ — `simpleWhy`.
5. «Не то» (`/drop`) убирает тайтл и запоминает в `dismissed`, чтобы больше не предлагать.
Альтернатива без лимитов: `claude-prompt` даёт текст для claude.ai, ответ вставляется через `import-text`.

### Гайды (`worker/lib/guide.ts → getGuide`)
- Порядок просмотра — из `viewingOrder` Yummy (сезоны, фильмы, OVA, с отметкой текущего).
- Для сериалов от 24 серий — арки и филлеры: названия серий из Jikan (если серий > 12),
  ИИ группирует их в арки; нет названий — ИИ строит арки «по памяти» (`aiArcsFromKnowledge`).
- Готовый гайд хранится в `guides` для всех. Пересборка: если гайд `incomplete` и старше 6 часов,
  или `aiPending` (гость открыл без ИИ) и зашёл пользователь. Архивные гайды владельца — из `data/guides.json`.

### Календарь и уведомления
- `GET /api/schedule` — расписание Yummy на неделю, пользователь может скрыть тайтлы (`dismissed` kind=calendar).
- Крон каждые 30 минут (`checkEpisodes`): сравнивает вышедшие серии с `aired_seen`; если вышла новая,
  пишет в Telegram всем, у кого тайтл в «Смотрю»/«В планах», включены уведомления и тайтл не скрыт.

### Отчёт недели (`worker/lib/report.ts`, `notify.ts`)
- `fetchAnnouncements`: анонсы и ожидаемое с Yummy (если Yummy не ответил — ошибка, а не пустой отчёт).
- `buildReport`: отбирает анонсы под вкус, раскладывает по группам и пишет «почему тебе» и связь с уже просмотренным.
- В боте — одна карточка-карусель: фото + «Отслеживать / Пропустить», «← / Yummy / Позже →».
  Решение записывается в `decisions` («Отслеживать» = запись `planned` в трекере), карточка редактируется на следующий тайтл
  (`editMessageMedia`), callback `r:<reportId>:<idx>:<t|s|n|b>`. Старая карточка удаляется при новой отправке.

### Telegram-бот (`worker/lib/telegram.ts`)
Привязка: на сайте код → `/start КОД` в боте. Команды: `/now` (что смотрю), `/today` (что посмотреть сегодня), `/calendar` (мои серии на неделю), `/search` или просто название.
Кнопки под уведомлением о серии меняют трекер (+1, пауза и т. п.).

### Расширение Chrome (`extension/`)
- `content.js` на `*.yummy-ani.me`: раз в секунду следит за адресом (Yummy — SPA) и выбранной серией.
  Серии на странице Yummy ищутся по смыслу, а не по классам (они случайные): `[role="button"][data-selected]` с числом;
  выбранная — `data-selected="1"`; рядом своя кнопка Yummy `button[aria-label="Отметить просмотренным"]`.
- Панель в закрытом Shadow DOM: статус, прогресс, главная кнопка «Досмотрел N-ю»
  (отмечает открытую серию, если она дальше отмеченной, иначе следующую), минус серия, статусы, оценка 1–10 после досмотра,
  сворачивание в плашку. `Alt+N` — отметить с клавиатуры (без подсказки в панели). Панель перерисовывается только при настоящих изменениях, полоска прогресса анимируется.
- Продолжить с того места: в первые 20 с после открытия тайтла сама выбирает следующую неотмеченную серию (настройка `autoNext`).
- Подсветка уже отмеченных серий в списке Yummy (класс `nya-seen`, настройка `marks`).
- Нажал на Yummy «Отметить просмотренным» у серии дальше отмеченной — отметка переносится в Nya.
- Через 80 % длительности серии при открытой вкладке панель подсвечивается и спрашивает «Досмотрел N-ю?».
- `player.js` — внутри плеера (iframe Alloha/Kodik/…; `all_frames`, активируется только если среди `location.ancestorOrigins` есть
  Yummy): находит `<video>`, раз в 5 с сообщает время панели (через `background.js` → фрейм 0 вкладки), продолжает с сохранённой минуты,
  кнопка «Пропустить опенинг» (+85 с, первые 4 минуты), скорость клавишами `[` `]` `\`, после конца серии — отсчёт до следующей.
  Видео не скачивает и никуда не отправляет.
- Панель по времени из плеера: досмотрел 90 % — серия отмечается сама (настройка `autoMark`); минута сохраняется в таблицу `progress`
  (`PUT /api/ext/progress`), начатые серии подсвечиваются полоской в списке Yummy, сайт показывает «Остановился на 7-й, 12:40».
- `popup.html/js` (кнопка на панели Chrome): «Продолжить смотреть» — Смотрю/На паузе, что можно смотреть, переход на Yummy.
- `background.js`: все запросы к `/api/ext/*` (токен не попадает в страницу Yummy), значок с числом тайтлов, где вышла
  неотмеченная серия (обновляется раз в 30 минут и после отметок).
- `options.html/js`: адрес сайта, токен, переключатели. Токен создаётся в Настройках сайта, в базе только SHA-256.

### «Досмотрел?» при переходе на Yummy (`src/components/WatchReturn.tsx`)
Клик по запасной ссылке на Yummy запоминается в localStorage; при возврате во вкладку через 4 минуты–8 часов
сайт спрашивает «Досмотрел N-ю серию?». Не спрашивает, если запись уже обновлена после клика, тайтл досмотрен/брошен,
это анонс или следующая серия ещё не вышла.

## 8. Фронт

- Роуты (`src/App.tsx`): `/`, `/anime/:id`, `/catalog`, `/calendar`, `/top100`, `/guides`,
  только для вошедших — `/tops`, `/tracker`, `/reports`, `/settings`; `/login`, `/register`.
- Данные: `useLoad(fn, deps)` (сбрасывает данные при смене deps, чтобы не мигал чужой тайтл), `api.get/post/put/del`.
- События между частями: `window` event `nya:entry` — запись трекера изменилась (страница тайтла обновляется).
- Дизайн «2++»: тёмный фон `#17141f`, акцент `#ff5a6e`, крупная типографика, стеклянные карточки, `Ambient` — размытый постер на фоне.
  Все цвета и радиусы — CSS-переменные в `src/styles.css`. Утверждённые макеты — на canvas-артефакте владельца.
- Интерфейс на «ты», коротко и по-человечески (см. `PRODUCT.md`).

## 9. Локальная разработка и проверки

1. `npm install`, `.dev.vars` с нужными переменными, `npm run db:migrate:local`.
2. `npm run dev:api` (или `wrangler dev --local`) и `npm run dev`.
3. Кроны вручную: `wrangler dev --test-scheduled`, затем `/cdn-cgi/handler/scheduled?cron=…`.
4. Типы: `npm run typecheck`.

## 10. Что можно развивать (идеи владельца)

- Расширенная история просмотров, продолжение с точного таймкода и выбор предпочитаемой озвучки по умолчанию.
- Официальные трейлеры YouTube на странице тайтла.
- Плеер своих локальных файлов с диска (пропуск опенинга, автопереход, отметки в трекере).
