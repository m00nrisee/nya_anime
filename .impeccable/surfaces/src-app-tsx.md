---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: []
---

# Surface brief: Nya Anime web app (all signed-in and public pages)

Scope: every page under src/ (shell, home, catalog, tops, tracker, title, calendar, guides, history, collections, community, reports, settings, login).
Mode: Operate. Audience: the owner and friends, desktop, mostly at night. Job: get to the next episode in one click; keep the tracker honest; pick what to watch next.
Constraints: PRODUCT.md (four sections with tabs; home like anime sites but led by the last watched title; light and dark themes). Desktop only, min-width 1200px. Contrast >= 4.5:1 in both themes.
Replaced worlds: lavender-black clone with blurred poster wash; then the "rental counter" slate world (rejected by the owner the same day for its structure).

Physical scene: one person at a desk, usually in a dark room late in the evening, sometimes by day; dark theme is the default, light theme on a switch.

## Direction contract

THESIS: A Japanese Swiss poster for your own watching: strict grid, big grotesque type and numerals, and soft grainy gradients that give each title its own colour field. Refuses both the streaming-clone chrome and flat grey dashboards.

OWN-WORLD: Near-black paper (dark) or cool grey paper (light); one soft multi-hue gradient field with film grain per feature (colour chosen by title id), hairline rules above every shelf, Golos Text with heavy numerals, 14px panels, 8px controls. Five status colours stay as stickers; vermilion is the one action colour.

STORY: The visitor sees the title they watched last, huge episode number, presses "Смотреть N-ю" or "+1"; below, poster rows like any anime site; four sections hold everything else.

FIRST VIEWPORT: Top bar (gradient dot logo, Главная + Смотрю/Найти/Неделя/Люди, search with /, theme switch, avatar); sub-tabs under the bar inside a section. Home: one gradient feature panel: poster, title, 104px episode numeral, progress, vermilion "Смотреть N-ю" and "+1", side column "Скоро выйдут у тебя". Then "Недавно смотрел" row.

FORM: seed: none (pinned) "японский швейцарский … мягкие градиенты, но с эффектом как зернистость", "3–4 крупных раздела", "главный экран как в большинстве аниме сайтов, но с обязательным пунктом аниме, которые я последний раз смотрел", "оба с переключателем".

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
