# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite + React + TypeScript on Cloudflare Pages; Cloudflare Workers for the API, auth, cron jobs and the Telegram bot webhook; Cloudflare D1 for data; Cloudflare Workers AI (Claude API later if quality or speed is not enough). Desktop only: no phone layout, no PWA. Full spec: `docs/SPEC.md`.

## Users

The owner, a Russian-speaking anime fan in Uzbekistan, plus other people who register (open registration, each with their own data). The owner opens the site on a PC, usually in the evening with the lights off, mostly to pick up where they stopped and go watch the next episode on Yummy Anime.

## Product Purpose

A personal anime companion, not a streaming site: it remembers where you stopped, decides what to watch next from your taste, explains how to watch long franchises (arcs, fillers, order), tracks new episodes and announcements, and sends each title out to Yummy Anime to actually watch it. Success: opening the site and being one click from the next episode.

## Positioning

Yummy Anime and AniLiberty are catalogs built around a player. Nya Anime has no player; it is built around the person: their progress, their saved tops, guides that know which episode they are on, and a weekly report on new announcements with "track / skip" decisions, all synced with a Telegram bot.

## Operating Context

- Main loop: open site → "Continue watching" → "Смотреть на Yummy Anime" → come back → "+1 серия".
- Picking something new: personal top written in plain words ("хочу как Фрирен, но с боями") and saved under a name; catalog with filters; Top-100.
- Weekly: a report of announcements in the site and the Telegram bot; choosing what to track.
- Calendar of ongoing episodes in Tashkent time.

## Capabilities and Constraints

- Sections: Главная (last watched first, then poster rows), Каталог, Топ-100, Мои топы, Трекер, Календарь, Гайды, Отчёты, Статистика, профиль.
- Lists (tops, catalog, tracker) switch between a poster grid and a compact list.
- Tracker statuses: Смотрю / В планах / Просмотрено / Брошено / На паузе; own score; reason for dropping.
- Guides are assembled automatically (order from relations, fillers from MyAnimeList flags, arcs by AI and marked as possibly inaccurate) with a spoiler-free mode.
- Titles, Russian names and the "Смотреть на Yummy Anime" link come from Yummy Anime (its public API at api.yani.tv); Shikimori and Jikan (MyAnimeList) fill in covers, scores, relations, schedule and filler flags.
- Real posters are hotlinked from those APIs, never copied to our server.
- Russian UI; time zone Asia/Tashkent (UTC+5).

## Brand Commitments

- Name: Nya Anime.
- The owner rejected three original concepts (neon, manga, soft lavender), then on 18 Dec 2026 rejected the AniLiberty/Yummy-style clone and its structure too.
- Standing preference since 18 Dec 2026 (owner's words): Japanese Swiss style with soft gradients that carry a grain effect; light and dark themes with a switch.
- Structure: four top sections (Смотрю, Найти, Неделя, Люди) with tabs inside each; the home page is shaped like most anime sites (rows of posters: new episodes, recommendations, Top-100, plans) but must always lead with the anime the person watched last.
- No banners, news, social links, mascots or seasonal decorations.
- Their logos, mascots and artwork are not reused.

## Evidence on Hand

- Owner's data from an earlier chat: top-100 with MAL scores (4 Dec 2026), two personal tops of 20, guides for Hunter x Hunter (2011), KonoSuba and Fairy Tail; currently on Hunter x Hunter episode 23 of 148.
- No testimonials, user counts or statistics exist; do not invent them.

## Product Principles

1. One click from the next episode.
2. The person's progress and taste lead; the catalog serves them.
3. Calm over busy: nothing on screen that is not the person's own data or a decision they need to make.
4. Spoilers are opt-in.
5. Honest data: label AI-made guides and stale scores with their date.

## Accessibility & Inclusion

Comfortable reading in a dark room (dark theme by default; a light theme is available): no glaring whites, text contrast at least 4.5:1, keyboard navigation (`/` focuses search).
