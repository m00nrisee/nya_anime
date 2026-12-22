# Как запустить Nya Anime на Cloudflare

Всё работает на одном Worker: он отдаёт сайт и API, хранит данные в D1,
строит топы через Workers AI и сам по расписанию проверяет новые серии.
Команды запускаются из папки проекта на своём компьютере (нужен Node.js 20+).

## 1. Один раз: подготовка

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npx wrangler d1 create nya
```

Команда выведет `database_id`. Вставь его в `wrangler.jsonc` вместо `00000000-…`.

```bash
npm run db:migrate
```

## 2. Telegram-бот

1. В Telegram открой @BotFather, отправь `/newbot`, придумай имя и логин бота. BotFather пришлёт токен.
2. Сохрани токен в Cloudflare (вставишь его, когда команда спросит):

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
```

3. Придумай любой длинный пароль из латиницы и цифр (например, 40 символов) и сохрани его как секрет вебхука:

```bash
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
```

4. Бесплатный ключ Gemini из Google AI Studio. С ним топы и арки гайдов строит Gemini, а не Workers AI.
   Если Gemini не ответит, сайт сам переключится на Workers AI.

```bash
npx wrangler secret put GEMINI_API_KEY
```

5. Необязательно, позже: ключ Claude API. С ним топы и арки гайдов строит Claude вместо Workers AI.

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

5b. Необязательно: GIF в комментариях и сообщениях (GIPHY; Tenor закрыт Google 30.06.2026).
   Зайди на developers.giphy.com → Create an App → тип «API» → скопируй API Key и сохрани:

```bash
npx wrangler secret put GIPHY_API_KEY
```

   Первый ключ — «бета» с ограничением (около 100 запросов в час; одинаковые поиски сервер кэширует на час).
   Для большего лимита в панели GIPHY нажми «Upgrade to Production» — нужны скриншоты панели GIF с подписью «Powered by GIPHY» (она уже есть).
   Без ключа кнопка GIF показывает «GIF пока не подключены на сервере», остальное работает.

5c. Токен приложения Yummy Anime (их API его требует). Создай приложение на yummyani.me/dev/applications,
   возьми **публичный** токен («Посылать в X-Application header»; приватный не нужен и никуда не вставляется):

```bash
npx wrangler secret put YANI_APP_TOKEN
```

   Без токена сайт работает как раньше, но API Yummy может начать отклонять запросы без него.

5d. Защита от ботов и лимит запросов.
   - Лимит запросов с одного устройства включается сам при деплое (`API_RATE` 300 чтений и `API_WRITE_RATE`
     90 изменений в минуту на сессию или IP; картинки не считаются). Это встроенный бесплатный ограничитель
     Cloudflare, в базу ничего не пишет. Числа меняются в `wrangler.jsonc` → `ratelimits`.
   - Галочка «я не бот» (Cloudflare Turnstile) на регистрации и сбросе пароля — необязательная.
     В панели Cloudflare: Turnstile → Add widget, домен `nyani.uk`, режим Managed. Затем:

```bash
npx wrangler secret put TURNSTILE_SECRET
```

     (вставить Secret key), а Site key (публичный) — в `wrangler.jsonc` → `vars` → `"TURNSTILE_SITE_KEY": "…"`,
     и `npx wrangler deploy`. Пока нет обоих ключей, формы работают без галочки.

5a. Аватарка бота: в @BotFather отправь `/setuserpic`, выбери бота и пришли картинку
   `public/bot-avatar.png` из папки проекта.

## 3. Выкладка

### Проверка без публикации

Для существующего сайта не создавай новую D1, не меняй её ID или домены.
На согласованной ветке релиза:

```bash
npm ci
npm run deploy:check
```

Команда выполняет тесты, TypeScript, production build, проверку отсутствия локальных
маршрутов плеера в публичных JS и проверочную сборку Worker через Wrangler
`--dry-run` в игнорируемую Git папку `.wrangler/deploy-check`. CI выполняет ту же проверку через `npm run verify`. Ничего не публикуется, remote D1 не изменяется.

### Подготовка существующей production-базы

Только на компьютере владельца, после согласования конкретной версии и проверки
Cloudflare-аккаунта:

```bash
npx wrangler whoami
npx wrangler d1 migrations list nya --remote
npx wrangler deployments list
```

Сверь аккаунт, текущую версию Worker и список миграций. Перед применением схемы
создай защищённую резервную копию вне репозитория (SQL содержит приватные данные,
не публиковать и не отправлять в чат):

```bash
mkdir -p "$HOME/nya-anime-backups"
chmod 700 "$HOME/nya-anime-backups"
umask 077
npx wrangler d1 export nya --remote --output "$HOME/nya-anime-backups/nya-$(date +%Y%m%d-%H%M%S).sql"
```

То же одной командой (сжатая копия, хранятся последние 12): `bash scripts/backup-db.sh`.
Делать раз в неделю и перед каждой миграцией.

При ошибке экспорта или неожиданном списке миграций остановись. После проверки
копии и **отдельного разрешения владельца на production**:

```bash
npm run db:migrate
npm run deploy
```

`deploy` повторно выполняет `verify` до публикации. Не запускай production с
`.dev.vars` в качестве секретов Worker, не копируй LOCAL_BOOTSTRAP или
KODIK_*_PREVIEW в настройки production. URL уже настроен на https://nyani.uk;
не заменяй его на workers.dev.

### Приёмка после публикации

Проверить главную, каталог, тайтл, вход, трекер/профиль, гайды, уведомления,
Telegram (с существующим вебхуком) и отсутствие доступа к локальным player API.
При критической регрессии остановить дальнейшие изменения и выбрать предыдущую
версию Worker в Cloudflare; откат Worker не откатывает D1,
восстановление базы — отдельное решение с учётом новых записей.

**Публичный Kodik доступен после отдельной настройки.** Локальные preview API
по-прежнему закрыты на публичном хосте; публичные API используют другой режим
и требуют разрешённых тайтлов и стран. Настройка в разделе «Плеер».

## 4. Первый вход

1. Для пустой production-базы сначала требуется защищённая инициализация владельца с `OWNER_BOOTSTRAP_SECRET` (секрет Worker, не в Git). Обычная регистрация до инициализации возвращает 503. **Первый авторизованный при инициализации пользователь становится админом**,
   и в его аккаунт сразу загружается архив: просмотренное из Топ-100, «Хантер х Хантер» на 23-й серии
   и два архивных топа.
2. Зайди в «Настройки» → «Админ» → **«Подключить бота к сайту»**. Это привяжет вебхук и меню команд.
3. Там же, в блоке Telegram, нажми «Привязать Telegram» и открой бота по ссылке.

## Разработка у себя

```bash
npm run db:migrate:local
```

```bash
npm run dev:api
```

```bash
npm run dev
```

Сайт откроется на http://localhost:5173, API работает на 8787.
Для первой регистрации в пустой локальной базе добавь `LOCAL_BOOTSTRAP=1` в локальный `.dev.vars` и запусти `npm run dev:api`. Не добавляй эту переменную в production или Git; после создания владельца удали её. Для существующей базы она не нужна.
При ручном запуске API используй `npx wrangler dev --port 8787 --local --local-upstream localhost:8787`. Без `--local-upstream` Wrangler может подставить production-хост из routes в URL локального запроса, и защищённая инициализация вернёт 503. Не отключай проверку локального hostname и не используй remote-режим для этой проверки.
Если wrangler не может достучаться до Yummy Anime (бывает за прокси), запусти `scripts/dev-proxy.mjs`
и пропиши в `.dev.vars` строку `YANI_BASE=http://localhost:8788/yani`.

Проверить расписание локально: запусти `npx wrangler dev --test-scheduled`, затем открой
`http://localhost:8787/cdn-cgi/handler/scheduled?cron=*/30+*+*+*+*` (новые серии)
или `…?cron=0+4+*+*+1` (отчёт).

## Что где

| Что | Где |
| --- | --- |
| API и расписание | `worker/` (`routes.ts`, `index.ts`, `lib/`) |
| Схема базы | `migrations/0001_init.sql` |
| Архив владельца | `worker/data/` (Топ-100, топы, гайды) |
| Сайт | `src/` (`pages/`, `components/`, `styles.css`) |
| Общие типы | `shared/types.ts` |

## Обновление

После `git pull` сначала выполни `npm ci` и `npm run deploy:check`.
Для production следуй разделу 3: проверить целевой аккаунт, миграции,
резервную копию и получить согласие на публикацию.

## Свой домен (nyani.uk)

Домен куплен в Cloudflare и подключён в `wrangler.jsonc` (блок `routes`, `custom_domain: true`):
`nyani.uk` и `www.nyani.uk` (с www сайт перенаправляет на адрес без www). `SITE_URL` = `https://nyani.uk`.
DNS-запись и сертификат Cloudflare создаёт сам при `npm run deploy`. Старый адрес `*.workers.dev` тоже продолжает работать.

После переезда на домен:
1. Войти на `https://nyani.uk` заново (сессия привязана к адресу).
2. **Настройки → Админ → «Подключить бота к сайту»** — чтобы Telegram слал обновления на новый адрес.
3. По желанию выключить ECH: **SSL/TLS → Edge Certificates → Encrypted ClientHello** (см. ниже про Chrome без VPN).

## Плеер

Расширение Chrome удалено в Platform V3; не восстанавливать архив или extension API.
Локальный предпросмотр и публичный режим разделены. Владелец подтвердил
разрешение для разрешённых тайтлов. Для публичного запуска после успешного
деплоя задать секреты Worker через интерактивный запрос Wrangler (значения не в чат и не в Git):

```bash
npx wrangler secret put KODIK_API_TOKEN
npx wrangler secret put KODIK_PUBLIC_SHIKIMORI_IDS
npx wrangler secret put KODIK_PUBLIC_COUNTRIES
npx wrangler secret put KODIK_PUBLIC_ORIGINS
npx wrangler secret put KODIK_PUBLIC_ENABLED
```

Значения:
- KODIK_API_TOKEN — новый токен Kodik; не использовать опубликованный ранее токен.
- KODIK_PUBLIC_SHIKIMORI_IDS — точные ID Shikimori разрешённых тайтлов через запятую. Не использовать `*`. Если владелец имеет разрешение на весь каталог провайдера, можно явно задать `ALL`. Например, 20 — первый Naruto, только если именно он разрешён.
- KODIK_PUBLIC_COUNTRIES — коды стран, в которых разрешён публичный показ через запятую (например UZ, только если входит в разрешение). Если подтверждён показ во всех странах, можно явно задать `ALL`. Всегда учитываются блокировки Kodik по стране и сезонам, неизвестная страна запрещена.
- KODIK_PUBLIC_ORIGINS — официальные HTTPS origins плеера из кабинета, через запятую, без путей.
- KODIK_PUBLIC_ENABLED — `1`, **последним**. Для аварийного отключения выставить `0`.

Гости могут смотреть разрешённые тайтлы, запись прогресса требует аккаунта.
Сервер использует географию Cloudflare request.cf.country без подстановок, не
использует локальный bridge и не выдаёт токен. Неизвестная или запрещённая
страна закрывает показ. Дополнительно рекомендуется Cloudflare WAF rate limiting
для public API. Публичные таймкоды AniSkip отдельно опциональны:
`npx wrangler secret put ANISKIP_PUBLIC` со значением `1` только после
проверки условий этого источника.
После включения проверить в инкогнито разрешённый тайтл, запрещённый тайтл,
источник, переключение озвучек, затем обычный аккаунт и сохранение прогресса.
Если Kodik не принимает прямые запросы с Cloudflare, обратиться к провайдеру;
не обходить блокировки и не подменять страну.

## Если сайт не открывается в Chrome без VPN

Некоторые провайдеры обрывают соединения с ECH (Encrypted Client Hello), а Chrome включает его для сайтов на Cloudflare.
Safari ECH не использует, поэтому там всё работает. Ошибки в Chrome: `ERR_CONNECTION_RESET` или `ERR_QUIC_PROTOCOL_ERROR`.

На своём Mac выключить ECH в Chrome:

```bash
defaults write com.google.Chrome EncryptedClientHelloEnabled -bool false
```

Затем Cmd+Q и открыть Chrome заново. Для всех посетителей сразу: подключить свой домен
и выключить ECH в Cloudflare (SSL/TLS → Edge Certificates → Encrypted ClientHello → Off).
На адресе `workers.dev` такой настройки нет.
