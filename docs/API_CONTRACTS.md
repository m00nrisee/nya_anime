# API_CONTRACTS — серверные контракты Nya Anime

Владелец контрактов: Claude Code (backend). Потребитель: ChatGPT (src/).
Типы TypeScript: `shared/platform.ts` в ветке `feat/personal-platform` (и `shared/social.ts`, `shared/personal.ts`).
Общие правила для всех маршрутов ниже:
- нужна сессия (кука); без неё — `401 {error}`; изменяющие запросы — только со своего сайта (иначе 403);
- ошибки: `{ error: string }` с кодом 400 (неверные данные), 404 (нет или чужое — не различаются), 409 (повтор), 413 (тело > 64 КБ), 429 (лимит);
- ответы не кешируются (`cache-control: no-store`); чужие данные недоступны ни по какому id;
- дни — `YYYY-MM-DD` по Ташкенту (UTC+5), как в `/api/stats` и wrapped.
- Пример данных ниже вымышленный.

Миграция для всех четырёх задач — одна аддитивная `migrations/0009_platform.sql` (после 0008 из BACKEND-001). Production D1 не изменять до общей приёмки.

---

## BACKEND-002 — история и статистика — IMPLEMENTED (498b089, CI 50240672298)

### GET /api/history
Параметры (все необязательны):
- `limit` 1..100, по умолчанию 50;
- `cursor` — непрозрачная строка из прошлого ответа `nextCursor`;
- `from`, `to` — `YYYY-MM-DD` включительно; неверная дата — 400;
- `animeId` — только один тайтл;
- `order` — `desc` (новые сверху, по умолчанию) | `asc`.

Ответ `HistoryPage`: `{ items: HistoryItem[], nextCursor: string | null }`.
`HistoryItem`: `{ id, animeId, episode, minutes, at, day, fillerSkipped, title, url, poster }`.
- Пустая история → `{ items: [], nextCursor: null }` (это «нет данных», UI так и показывает).
- История пишется только при реальных отметках серий (+1, смена серии, пропуск филлеров). Импортированные из других сервисов записи трекера в историю не попадают и даты не выдумываются.
- Повторная отметка уже зачтённой серии новую строку не создаёт (с BACKEND-002).

### GET /api/stats/period
Параметры: `from`, `to` (`YYYY-MM-DD`, обязательны, `from <= to`), `bucket` = `day` | `week` | `month` (по умолчанию `day`).
Пределы: `day` — до 366 дней, `week`/`month` — до 5 лет; иначе 400.

Ответ `PeriodStats`:
```ts
{ from, to, bucket,
  coverage: 'full' | 'partial' | 'none',
  historySince: string | null,
  episodes, minutes, titles, completed, skippedFillers, activeDays: number | null,
  series: { key, episodes: number | null, minutes: number | null }[],
  genres: { name, count }[] }
```
- `coverage: 'none'` (история пуста или период целиком раньше `historySince`) → все числа `null`, все точки `series` с `null` → UI пишет «нет данных», не «0».
- `full`/`partial` → числа (0 — это реальный ноль). В `partial` точки до `historySince` = `null`.
- `series` содержит каждый интервал периода по порядку (без пропусков); `week` — ключ понедельника.
- Серия считается один раз (первый зачёт), повторы не удваиваются.
- `skippedFillers` входит в `episodes` и `minutes` и показывается отдельным счётчиком.
- `minutes` — номинальные (длительность из каталога; для старых записей без длительности — 24, как в /api/stats).
- `completed` — по дате завершения в трекере.
- `/api/stats` и `/api/personal/wrapped` не меняются (wrapped.skippedFillers теперь число вместо null, если за год есть история).

### POST /api/entries/:id/skip-fillers
Тело `{ episodes: number[] }` (1..200 номеров). Тайтл должен быть в трекере (иначе 404) и иметь сохранённый гайд с филлерами.
Принимаются только серии, которые в гайде помечены `kind: 'filler'` (не recap) и ещё не зачтены; иначе 400 с перечнем.
Серии записываются в историю с `fillerSkipped: true` и длительностью тайтла (если длительность неизвестна — 0 минут, без подстановки).
Если пропущенные филлеры идут сразу после текущей серии, `entry.episode` продвигается до конца непрерывного блока.
Ответ `SkipFillersResult`: `{ skipped: number[], episode: number }`.
Плеерные события (OP/ED, перемотка) сюда не относятся — это трек ChatGPT; пропуск OP/ED не уменьшает зачтённое время, так как зачёт идёт по номинальной длительности серии.

---

## BACKEND-003 — коллекции — IMPLEMENTED (498b089, CI 50240672298)

Коллекции приватны всегда (публикации нет; отдельная задача). Отдельно от AI-топов и статусов трекера: добавление в коллекцию не меняет трекер.
Лимиты: 50 коллекций, 500 тайтлов в коллекции; название 1..60 символов (уникально без учёта регистра, включая кириллицу → 409), заметка до 500.

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | /api/collections | — | `{ items: CollectionSummary[] }` (по updatedAt убыв.) |
| POST | /api/collections | `{ name, note? }` | `201 { collection: Collection }`; 409 повтор имени; 400 при превышении лимита |
| GET | /api/collections/:id | — | `{ collection: Collection }` |
| PUT | /api/collections/:id | `{ name?, note? }` | `{ collection }` |
| DELETE | /api/collections/:id | — | `{ ok: true }` (тайтлы и трекер не трогаются) |
| POST | /api/collections/:id/items | `{ animeId }` | `201 { collection }`; 409 уже есть; добавляется в конец |
| DELETE | /api/collections/:id/items/:animeId | — | `{ collection }`; 404 если не было |
| PUT | /api/collections/:id/order | `{ animeIds: number[] }` | `{ collection }`; 400 если не точная перестановка текущих тайтлов |
| GET | /api/collections/by-anime/:animeId | — | `{ ids: number[] }` — какие мои коллекции содержат тайтл |

`CollectionSummary`: `{ id, name, note, count, posters (до 4), createdAt, updatedAt }`; `Collection` = то же без posters + `items: CollectionItem[]` по `position`.
Экспорт/импорт резервной копии: ключ `collections` добавлен в `/api/me/export`; импорт объединяет по названию, без дублей, без публикации.

---

## BACKEND-004 — рекомендации — IMPLEMENTED (498b089, CI 50240672298)

`GET /api/personal/recommendations` — тот же адрес, ответ расширен аддитивно (`PlatformRecommendations`):
```ts
{ items: { anime: AnimeCard, reason: string, signals: ('genres'|'community'|'rating')[] }[],
  personalized: boolean, community: boolean }
```
- Старые поля `items[].anime`, `items[].reason`, `personalized` сохранены.
- `community` — сигнал от агрегатов только тех, кто включил публичный профиль и сравнение вкусов (`enabled`, `compareTaste`, не скрыт модератором), минус заблокированные в обе стороны. Минимум 5 разных людей на тайтл; число в причине огрублено («5+», «10+», «25+»); имена и оценки не раскрываются.
- Исключаются тайтлы трекера, скрытые (dismissed) и «пропустить» из отчётов. Без внешнего ИИ.
- Если данных мало — прежний алгоритм (жанры + рейтинг каталога); `community: false`.

---

## BACKEND-005 — уведомления — IMPLEMENTED (498b089, CI 50240672298)

### GET /api/me/notifications → `NotificationSettings`
`{ telegramLinked, episodes, reports, mode: 'instant'|'daily', dailyHour (0..23, Ташкент), mutedTitles, pending }`

### PUT /api/me/notifications — тело `NotificationSettingsPatch` → `NotificationSettings`
`{ episodes?, reports?, mode?, dailyHour? }`; неверные значения — 400. `PUT /api/me {notifyEpisodes, notifyReports}` продолжает работать.
Выключение уведомлений по тайтлу — как раньше: `PUT /api/entries/:id { notify }`.

Поведение сервера:
- новая серия ставится в очередь один раз на (пользователь, тайтл, серия) — без дублей;
- `instant` — отправка в ближайший запуск cron (каждые 30 мин); `daily` — одна сводка в выбранный час, не чаще раза в сутки;
- не отправляется, если серия уже отмечена просмотренной, тайтл скрыт из календаря, уведомления выключены или Telegram отвязан;
- до 3 попыток с увеличивающейся паузой; бот заблокирован пользователем (403) — без повторов; в журнал ошибок попадает только код, без токенов и текста сообщений;
- отвязка Telegram (`DELETE /api/me/telegram`) работает как раньше. Тестовые сообщения реальным пользователям не отправляются.

---

## Известные ограничения реализации (498b089)
- `GET /api/history` фильтрует по тайтлу через `animeId`; текстового поиска по названию нет (SQLite lower() не понимает кириллицу — при необходимости добавлю отдельной задачей).
- Минуты в истории — номинальные; у старых записей без длительности в каталоге стоит 24 (как в `/api/stats`). Новые пропуски филлеров с неизвестной длительностью пишутся как 0.
- Доставка уведомлений — каждые 30 минут (cron); `pending` старше 3 суток помечается `skipped`; обработанные записи очереди хранятся 30 дней.
- Импорт резервной копии идёт пачками по 100 и не атомарен целиком; повтор безопасен (идемпотентен).
