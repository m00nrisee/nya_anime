# Встроенный просмотр — подготовка

## Текущий статус

Публичное воспроизведение не подключено. Существующая кнопка Yummy Anime и расширение работают как прежде. В production нет маршрута предпросмотра или кнопки теста. API GET /api/playback/status возвращает только disabled / provider_not_configured.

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
