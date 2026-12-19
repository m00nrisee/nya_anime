# Встроенный просмотр — подготовка

## Текущий статус

Публичное воспроизведение подготовлено отдельным выключенным по умолчанию режимом; см. последний раздел. В актуальной объединённой платформе V5 внешняя кнопка Yummy Anime и расширение удалены по решению владельца. Локальный предпросмотр остаётся в dev-сборке и закрыт локальными серверными проверками; публичный режим включается отдельно. API GET /api/playback/status не раскрывает сведения о провайдере.

Актуальный порядок тестирования и реализованные функции описаны ниже в разделе «Проверка объединённой V5». Более ранние разделы — журнал этапов разработки, их описание незавершённых функций может быть устаревшим.

## Локальный предпросмотр

1. Запустить стандартное локальное окружение (см. DEPLOY.md). Для Vite открыть локальную страницу тайтла, нажать «Тест плеера».
2. Проверить выбор серии, предыдущую/следующую, большие списки и мобильную ширину.
3. Выбрать собственный тестовый MP4/WebM. Файл не отправляется на сервер, object URL освобождается при смене файла/серии/уходе. История просмотра не меняется.
4. Поставить видео на паузу, закрыть и заново выбрать тот же файл в той же серии. Позиция восстанавливается в рамках текущей страницы. Переключение на другой файл/серию не переносит позицию. При перемотке в конец без просмотра завершение не засчитывается; для локального теста требуется 90% объединённых действительно проигранных диапазонов и достижение конца (или последних 10%). Повторно проигранные интервалы не суммируются дважды. Перезагрузка страницы очищает локальные checkpoint; никакой записи в D1.

5. Гайд загружается только из сохранённых данных (GET /api/anime/:id/watch-markers с числовым ID; при отсутствии кэша используется архив). Никакой пересборки/AI. Имена арок не выдаются, чтобы не раскрывать спойлеры. Известные филлеры и пересказы помечены жёлтой точкой; смешанные/неизвестные и конфликтующие аннотации не пропускаются. Проверить оба направления, хвост филлеров и неполный гайд.
6. Опции пропуска и автоперехода выключены по умолчанию. Автопереход срабатывает только на реальном событии окончания и подтверждённом покрытии 90%, выбирает следующую доступную вышедшую серию (с учётом выбранной опции пропуска). В локальном режиме новый файл выбирается вручную, никаких внешних запросов или автоматического воспроизведения. Вручную всегда можно открыть любую вышедшую серию, включая филлер.

7. Настройки устройства (пропуск филлеров, автопереход, широкий режим, громкость, mute и скорость) сохраняются в localStorage под версионированным ключом. Не сохраняются личная история, файлы, серверные секреты. При отказе браузера плеер работает с безопасными значениями. Озвучка пока не доступна: подготовлен контракт restoreTrackPreference по точному ID тайтла и озвучки, без тихой подмены отсутствующего выбора.

## Пропуск опенингов и эндингов

Источник метаданных — [AniSkip API](https://api.aniskip.com/docs), публичный GET v2/skip-times/{MAL ID}/{номер серии} с types=op, types=ed и длиной реального видео в секундах. Разметка сообщества может отсутствовать или отличаться между монтажами. Используются только совпадающие по длительности (порог 1.5 секунды) интервалы OP/ED без конфликтов; mixed-сегменты, приблизительный запрос episodeLength=0 и догадки о смещении не используются. Источник указывается в UI. Кнопка появляется только внутри интервала и перематывает только после клика. Явно пропущенный остаток OP/ED учитывается отдельно от фактически воспроизведённых диапазонов для критерия завершения, обычная перемотка не зачтётся.

Для локальной проверки (в конце этапа) установить ANISKIP_PREVIEW=1 в локальном .dev.vars и использовать localhost. В production endpoint отключён даже с этим флагом; прежде чем включать публичную интеграцию, подтвердить допустимое использование hosted API, лимиты и провести live проверку. Таймаут 5 секунд, небольшой локальный кеш, без токенов и повторных запросов при каждой перемотке. Не использовать данные неподтверждённой версии как точные.

## Подключение лицензированного провайдера

Перед активацией требуются официальная документация API, согласованные домены и правила публичного использования, подтверждение права на воспроизведение соответствующих материалов. Секреты устанавливаются вне Git. Не использовать извлечение потоков, подмену origin/referrer или обход доступа.

- Валидатор нормализованного каталога validatePlaybackCatalog проверяет точное соответствие ID, номера вышедших серий, отсутствие дублей, ID и тип озвучек. Не копирует дополнительные поля поставщика в публичный ответ. resolvePlaybackSelection не подменяет отсутствующую серию или явно выбранную озвучку.
- Серверный каталог PlaybackCatalog: только ID тайтла, доступные номера серий и ID/названия озвучек; не содержит ключей или URL воспроизведения.
- Следующий этап: серверный адаптер к официальному API с точным сопоставлением ID, лимитами, таймаутами и безопасным кешированием. Источник воспроизведения отдельно от каталога, только после валидации выбранного эпизода, озвучки и разрешённого домена.
- Политика iframe/video, события паузы/завершения и синхронизация трекера проектируются по официальному контракту. До этого никакой автоматической записи прогресса и никаких внешних embeds.
- После тестов на локальном/preview окружении — отдельно проверить корректность прав, CORS/CSP, ограничения источника, отсутствие утечек ключей и возможность отката.

Без подтверждения прав/доступа интеграция остаётся выключенной.

## Учёт статистики (решение владельца)
- Пользовательское время включает явно пропущенные OP/ED. Перекрытия с воспроизведёнными интервалами объединяются, а не суммируются. При полном зачёте серии засчитывается её полная длительность.
- Известные пропущенные филлеры/пересказы отмечаются отдельно и также считаются сериями с полной номинальной длительностью (при отсутствии длительности не придумываем значение). Только осознанный пропуск вперёд или явная кнопка, без зачёта произвольной перемотки/клика на другой эпизод; повторный пропуск не увеличивает счёт. Если ранее пропущенная серия просмотрена, фактическое завершение заменяет пропуск.
- Локальный preview демонстрирует отдельный зачёт новой сессии; ранее отмеченное в трекере не дублируется. Серверная фиксация ещё не подключена, production не меняется.

## Документированный API поставщика (адаптер, не активирован)
- Владелец получил доступ к кабинету и предоставил инструкции поиска, iframe и postMessage. Поддержка требует добавить домен в кабинет в течение недели. Регистрация, право просмотра соответствующих материалов и разрешённые домены ещё не подтверждены. Токен заменяется владельцем и хранится вне Git; не использовать ранее раскрытое значение.
- worker/lib/kodikCatalog.ts: чистая нормализация ответа /search без сетевого запроса. Точное совпадение Shikimori ID и типа anime/anime-serial, известная страна зрителя, явные блокировки (включая сезоны/эпизоды), не считать спецвыпуски обычными, не угадывать среди нескольких сезонов, ограничить уже вышедшими сериями. Выдавать только нормализованный каталог и озвучки без ссылок и сырых данных. Неполный/неоднозначный ответ не активирует каталог. Условия стран должны быть повторно проверены при реальном разрешении на воспроизведение; данные API не сами по себе разрешение на показ.
- src/lib/kodikMessages.ts: чистый кодек документированных событий и команд. Проверять точное совпадение origin с явным allowlist и source с конкретным iframe, никогда не отправлять команды на '*'. Проверять числа и типы. Событие skip_button содержит только текст, не интервалы; не засчитывать по нему просмотр или время без подтверждённой разметки и перехода. time_update округлён и не доказывает сплошное воспроизведение; seek разрывает наблюдаемый интервал. Следующий этап — проверенный iframe сеанс и сопоставление событий серии/озвучки, затем безопасная запись в согласованный трекер. Реальный iframe, API fetch, токены и запись D1 отсутствуют, release guard сохраняется.

## Local metadata test after domain verification
Owner reports domain successfully added. Before testing replace previously exposed token. In a local untracked .dev.vars add KODIK_CATALOG_PREVIEW=1, KODIK_PREVIEW_COUNTRY=UZ (actual test country) and KODIK_API_TOKEN=<new token>. Never commit .dev.vars or enter token in chat. Sign in as an admin to the local Worker, request GET /api/playback/preview-catalog/<numeric Nya title ID>. The route is disabled on non-loopback hosts even with opt-in; it returns only normalized metadata and no embed/link. Fixed HTTPS POST with exact external ID, bounded response, 8s timeout, no redirects, generic errors. No production deploy or D1 writes. Actual API call pending local credentials; entitlement to play materials must be confirmed separately.

KodikSession reducer: exact episode/season/translation confirmation required (null numbers only for explicitly selected single-episode link). Observed playback coverage is an estimate from validated regular ticks, monotonic receive time and speed. Pause, seek, explicit time-query, skip label, stale gaps, identity change and material-duration change break continuity. End does not invent missing seconds. No direct persistent write, no iframe or server progress activation. Real provider event order needs validation before using for tracking.

## Official local iframe smoke
Owner reported /search HTTP 200, five results (no credentials or URLs recorded). After metadata gate is enabled, additionally configure local untracked KODIK_EMBED_PREVIEW=1, KODIK_AUTHORIZED_SHIKIMORI_IDS (comma-separated IDs of materials you are permitted to embed; no wildcard), KODIK_PREVIEW_ORIGINS (comma-separated exact HTTPS provider player origins explicitly permitted for the site). On the local watch preview page manually load tracks and select one, then open the test iframe. Server validates every lookup again, preserves geo/episode restrictions, requires local admin, exact title/track/episode, direct iframe path, and configured origin. Conflicting sources fail closed. Source links are returned only by the gated local endpoint, not catalog or public routes; no extraction/stream proxy. Client checks source/origin, uses minimal iframe sandbox, no origin/referrer spoofing. If provider requires a verified real domain, obtain approved staging origin from provider; do not bypass. Video playback, command ordering, iframe permissions, and public rights have not been live verified; no D1 progress writes or production activation.

## Local session UX
Online and local file playback modes share the episode list, preferences and guide controls. Exact source (title, episode, season, track, iframe URL) checkpoints are memory-only (bounded to 30); resuming requires an explicit click and confirmed identity/duration. On local opt-in, a duration-matched AniSkip segment may be credited only after explicit click, matching seek acknowledgement and a subsequent plausible provider time tick (five-second timeout). Native skip label alone and ordinary seeking never credit time. Auto-open of next episode requires a completed end and the exact same available track; no automatic playback before user gesture. No D1 writes, no public exposure, no provider restriction bypass. Live event order and allowed embeds remain to be validated.

## Tracker synchronization preparation
worker/lib/kodikProgressPlan.ts is a server-side **dry-run** planner. It validates bounded claims against server-resolved aired episode limits, known guide markers and duration-matched OP/ED intervals; combines intervals without overlap; distinguishes independent out-of-order episode credit from contiguous tracker position. Repeated claims do not add duplicate history; a known prior skip can be replaced by actual playback. Unknown duration is null, not guessed time. Browser samples are self-reported, not authenticated proof. No new endpoint, database mutation, or production activation. Before implementing D1 application, coordinate with current platform watch_log schema (including filler_skipped), atomically read/reconcile prior history and ensure manual/extension semantics remain unchanged. User-authorized live iframe test still needed. Resume prompt is reset on identity or major duration change; initial iframe position no longer overwrites the saved resume position before the user chooses.

## Live local catalog troubleshooting
Owner ran the official metadata query: HTTP 200, 496 ms, 5 rows, exact Shikimori 20. Node executed the actual adapter with the local title metadata (Nya 111, numeric Shikimori 20, 220 aired) and normalized all 220 episodes. Workerd route still returned generic provider_unavailable. This change preserves the local admin gates and fixed HTTPS/no redirects, but uses explicit native fetch, URL-encoded string body, abort controller and bounded single UTF-8 decode instead of streaming decoder. It returns only fixed diagnostic codes and optional upstream HTTP status for local preview failures; never raw response, URLs, tokens or exception messages. Actual Workerd cause/repair still requires local retest.

## Local Workerd network error workaround
Live Worker returned request_failed despite Node resolving 220 episodes. For local connectivity debugging only, set KODIK_LOCAL_BRIDGE=1 in untracked .dev.vars and run npm run dev:kodik in its own terminal, then restart npm run dev:api. The authenticated Node metadata bridge binds only 127.0.0.1:8789, requires the same local token and country, exact form and fixed upstream HTTPS /search; no arbitrary target, redirects, media streams, public proxy or token output. Normal preview admin, host and source authorization gates still apply. No automatic fallback after provider rejection; if provider denies authorized use, stop. This is an explicit local transport, not a production fix. Do not configure in production. Actual local test pending.

## Compatibility root cause (redirect mode)
The isolated local Workerd GET probe reached both Node bridge (HTTP 403 on deliberately unauthenticated GET) and Kodik (HTTP 401 on unauthenticated GET), so basic networking was working. Cloudflare documents redirect:error support opt-in before 2026-12-22; repository compatibility_date is 2025-09-01. Switch Kodik fetch to redirect:manual, still reject all non-2xx including 3xx without following or exposing Location, no global compatibility/security change. New Workerd regression test runs the real adapter against localhost fixture at repository compatibility date. Use direct mode again (KODIK_LOCAL_BRIDGE=0 or remove flag); live authorized source must still be tested. No token, media or external request in CI.

## Проверка объединённой V5 (2026-12-19)

Ветка `integration/kodik-platform-check` включает обе миграции плеера 0010–0011 и платформу V5 с миграциями 0012–0014. Плеер использует новые компоненты Select/Checkbox/Toggle, токены темы и адаптивную сетку. Прогресс остаётся opt-in. При подтверждённой записи обновляются локальный трекер, watch_log, MAL ID и журнал entry_log (вторичная запись, ошибка журнала не отменяет уже сохранённый прогресс). В сетке восстанавливаются отдельно зачтённые эпизоды; пропуск отмечается отдельно от просмотра. Повторный просмотр пропущенной серии заменяет запись плеера, а не добавляет дубликат.

1. Остановить старые локальные серверы. В отдельном тестовом каталоге обновить ветку, установить зависимости, выполнить `npm run db:migrate:local`, затем `npm run build`. Не использовать remote или deploy.
2. Сохранить имеющийся .dev.vars вне Git. Для локального администратора и уже разрешённого тайтла нужен `KODIK_PROGRESS_PREVIEW=1` вместе с ранее настроенными флагами. Не передавать токен и не включать флаги в production. Прямой режим — предпочтительный; существующий локальный bridge оставлять только при необходимости.
3. В двух терминалах запустить `npm run dev:api` и `npm run dev`. Открыть тестовую страницу через локальную карточку тайтла или `/watch-preview/naruto-tv-1`. Включить настройку «Сохранение прогресса и озвучки» до открытия источника. Использовать тестовый локальный аккаунт, а не production.
4. Проверить позицию после паузы/перезагрузки, предыдущую/следующую серию, сохранение той же озвучки, обычную перемотку без зачёта, подтверждённый пропуск OP/ED с зачётом, пропуск филлера и повторный просмотр, зачёт после окончания, отдельный пропущенный/просмотренный цвет, совпадение журнала и трекера. Проверить светлую/тёмную/OLED тему, размер 390px и широкий режим.
5. Живой тест новой версии с реальными iframe-событиями, аккаунтом и устройствами ещё не проведён. Для публичного выпуска отдельно подтвердить права на конкретные материалы и допустимость публичного использования; локальные флаги не являются публичным разрешением.


## Встроенная карточка и статистика (2026-12-19)

Локальный администратор: открыть `/anime/naruto-tv-1`, нажать «Смотреть» — плеер раскрывается внутри карточки. Отдельный `/watch-preview` сохранён для диагностики. Настройки автовыбора OP и ED независимы, по умолчанию выключены; используется точное совпадение длительности и таймкода AniSkip, максимум одна автоматическая команда на сегмент. Нативные кнопки Kodik не дублируются. Произвольная перемотка не добавляет время.

Завершение эпизода и учёт времени разделены: подтверждённое окончание у конца серии отмечает серию независимо от процента покрытия. Отдельная миграция 0015 создаёт журнал времени по локальному аккаунту и сессии; каждая сессия хранит объединение наблюдаемых интервалов без повторного зачёта внутри этой сессии, а повторное открытие начинает новую сессию. Пропущенные OP/ED включаются в зачтённое время при повторной серверной проверке; реальное воспроизведение выводится отдельно. Целые пропущенные филлеры учитываются в трекере, не как время на сайте. Данные самодекларируемые, не подходят для наград. Старые часы трекера не меняются и старые сессии не восстанавливаются. Запись примерно раз в 30 секунд, на паузе и при уходе с компонента; резкое закрытие вкладки может потерять последний интервал.

После `npm run db:migrate:local` и перезапуска проверить частичный просмотр, паузу, собственный публичный профиль (вкладка обзора), автопропуск и завершение после перемотки. Локальные флаги и права администратора обязательны; не включать в production. Проверка реального iframe и внешнего вида остаётся ручной.


## Карточки серий (19 декабря)
Плеер внутри тайтла: источник и озвучка выше видео, вертикальные карточки с названием и кадром при наличии, отдельная кнопка watched/unwatched. Для названий используются точные MAL ID/номера Jikan, для кадров — явно нумерованные элементы публичных метаданных AniList; нет сопоставления по позиции списка, без внешних ссылок на просмотр. При недоступности данных используется номер и постер тайтла. Миграция 0016 хранит ручные отметки отдельно от watch_log и времени просмотра; они меняют состояние и счётчик карточек плеера, не переписывают исторический трекер. Подтверждённое завершение серии очищает ручное переопределение. Production-плеер не активирован, ссылки Yummy на карточке тайтла удалены. Старые внешние данные каталога не менялись.


## Компоновка по эскизу владельца (19 декабря)
Локальная карточка сразу монтирует плеер, без «Открыть плеер». Кнопка «Смотреть» только прокручивает к нему. После каталога открывается сохранённая озвучка, если доступна, иначе первая разрешённая для выбранной серии; сам браузер/Kodik может требовать нажатия Play. Верхняя строка: компактный селектор озвучек, выпадающие настройки, предыдущая/номер/следующая. Справа панель серий высотой с видео и панель управления, на узком экране переносится под плеер. Режим своего файла, UI и обработчики удалены. Сохранены существующие метки, таймкоды, учёт времени, проверка разрешения источника и локальные ограничения. Production не активируется.


## Статусы серий и ошибки синхронизации (19 декабря)
Просмотренные карточки имеют зелёный фон, пропущенные по гайду — жёлтый, активная серия сохраняет акцентную рамку. Иконка глаза выполняет ручную смену статуса; галочки удалены. Ошибки загрузки позиции, отметок и записи прогресса находятся в раскрываемых настройках с индикатором, без смещения плеера. Код HTTP показывается для ошибок чтения. При HTTP 403 проверить локальные флаги и админ-сессию; при HTTP 500 проверить локальные миграции и журнал Wrangler. Встроенный iframe использует URL конкретной серии из API без дополнительных параметров; оформление внутри iframe управляется провайдером. Настройки дизайна в кабинете для production-домена не подтверждены на localhost; не подменять referrer/домен и не добавлять неподтверждённые параметры.


## Стекло и ручные отметки (19 декабря)
Панель над видео занимает всю ширину, селектор озвучки, настройки и навигация распределены по сетке; боковая панель, карточки, кнопки и выпадающие меню полупрозрачны и используют цвета темы. Глаз мгновенно меняет состояние карточки, независимо от очереди автоматических завершений; запись выполняется отдельно, с последовательными запросами и защитой от устаревших ответов. Если запись невозможна или синхронизация выключена, отметка остаётся только в текущей вкладке, а несохранённые изменения обозначены точкой; повтор доступен в настройках. Ручная отметка не добавляет просмотренное время и не переписывает историю трекера. Миграций и изменений условий доступа нет.


## Подготовка релиза платформы
Стрелка настроек заменена общей SVG-иконкой, вращается при открытии. Проверка
`npm run deploy:check` выполняет production guard и dry-run Worker. Публичный
просмотр не активирован; маршрут и компоненты предпросмотра исключены из production
JS, серверные проверки localhost/admin остаются. Следовать DEPLOY.md для
резервирования D1 и отдельной приёмки перед реальным deploy.


## Публичный режим (19 декабря)
Владелец подтвердил разрешение публичного показа разрешённых тайтлов. Введены отдельные public endpoints и gate: только https://nyani.uk, явно заданные Shikimori ID, страны и HTTPS origins, реальная страна из Cloudflare. Гости смотрят без входа; запись позиции, просмотренных серий и времени только собственным аккаунтом. Local preview остаётся localhost/admin-only; публичный режим не использует bridge. API ограничен по IP, токен не выдаётся. Настройка через секреты и ручная приёмка в DEPLOY.md; выключен, пока не задан KODIK_PUBLIC_ENABLED=1. AniSkip публично отдельно opt-in. Реальная доступность провайдера с Cloudflare проверяется после deploy.

### 2026-12-19 — аудит публичного просмотра

- Метаданные карточек: окна по 20 эпизодов, Jikan, AniList, запасной Kitsu по единственному точному MAL mapping; русское название при наличии, без выдуманных названий. Неполный результат кэшируется недолго. Реальная выдача каждого внешнего API требует проверки после деплоя.
- Публичные записи требуют same-origin JSON, сессии, лимитов по IP и аккаунту и потокового ограничения размера тела. Статистика просмотра основана на сообщениях браузера и не является доказательством просмотра; не использовать как защищённые рейтинги/награды.
- Сохранены последующие изменения основной ветки, в том числе миграции 0017–0020. Не деплоить предшествующий коммит в обход них. Публичный режим закрыт до явной конфигурации прав и территории.

### 2026-12-19 — глобальное разрешение
Владелец сообщил, что разрешение охватывает все тайтлы и страны. Явное значение `ALL` в KODIK_PUBLIC_SHIKIMORI_IDS и KODIK_PUBLIC_COUNTRIES включает эту область только в публичном режиме; точные идентификаторы, реальные страны, ответ API, региональные и сезонные блокировки, HTTPS origins и локальный режим остаются без ослабления. Не использовать `ALL` при частичном разрешении. 
