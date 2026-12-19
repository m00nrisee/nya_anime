# Surface brief: src/App.tsx (whole web UI)

- Mode: Operate.
- Look: keep the incumbent look as of 86a3ee0 (dark #17141f, coral #ff5a6e, green #2fd58a, yellow #ffc94d, pill buttons, Onest). Do not restyle.
- Structure (owner, 2026-12-18), after AniLiberty: top nav Главная / Каталог / Расписание / Мой список / Сообщество with a tab row under the active section; home slider led by the last watched title; poster rows with episode label and «Смотреть»; block heads = title + chevron + muted subtitle; schedule = weekday tabs + 6-column poster grid.
- Gradient: coarse film grain over a yellow → coral → violet radial gradient (`.grain .grain-fill`, `.ambient-grain`), only behind hero areas.
- Density (owner, 2026-12-18): compact sizes, panel cards with full titles, no explanatory paragraphs. AniLiberty only as a density/order reference; never copy its wording or details.
