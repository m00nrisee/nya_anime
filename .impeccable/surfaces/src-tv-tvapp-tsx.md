---
version: 1
slug: "src-tv-tvapp-tsx"
primary_target: "src/tv/TvApp.tsx"
related_targets: []
---

# Surface brief: /tv (TV version, remote control)

- Scope: `src/tv/*` — routes /tv, /tv/anime/:id, /tv/catalog, /tv/search, /tv/lists, /tv/schedule, /tv/login; site page /tv-code (approve TV login).
- Mode: Operate. Audience: the owner and members on a living-room TV (Android TV / Google TV first), 2–3 m away, evening, lights off, remote with arrows / OK / Back only.
- Job: one OK to the next episode; browse lists, schedule, catalog and search without a keyboard; sign in with a code from the phone or with login + password on an on-screen keyboard.
- Constraints: incumbent world (dark #17141f, coral #ff5a6e, Onest, pill buttons, grain gradient behind hero only); player is ChatGPT's track — «Смотреть» opens the existing title page player; 10-foot sizes: body ≥ 24px at 1080p, safe area 5%; no hover-only affordances.
- Owner decisions 2026-12-22: home «Продолжить во весь экран»; Android TV; login both ways, code confirmed on the website (no phone app).

## Direction contract

THESIS: The TV opens already pointed at the next episode: the focused default is «Продолжить · серия N», never a promo carousel of strangers' picks.

OWN-WORLD: The site's dark plum ground, coral as the only action colour, Onest, pill buttons. Signature move: ambient poster light — the backdrop is the focused title's poster, blurred and grained, cross-fading as focus moves, so the room is lit by what you point at. Focus is a coral ring with a slight lift; nothing else glows.

STORY: Turn on → the watched title fills the screen with «Продолжить» focused → OK plays, Down reveals shelves (Смотрю, Сегодня выходит, Запланировано, Онгоинги, Популярное) → Left opens the rail (Главная, Поиск, Каталог, Списки, Расписание, Вход/Профиль).

FIRST VIEWPORT: 1920×1080, 96px side / 54px top safe area. Collapsed icon rail 112px at left. Hero fills top ~64% (no kicker): title 76px/800, meta 28px, episode progress bar, buttons 68px tall: [▶ Смотреть серию N] (focused), [✓ Отметить серию], [О тайтле]; sharp poster 360×540 at right. First shelf peeks at the bottom edge.

FORM: continue-first fullscreen hero + shelves, position 3 of 7; seed: 7139564f51c42e51 (degraded roll).

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
