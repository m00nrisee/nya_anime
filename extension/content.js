// Панель Nya на странице тайтла Yummy Anime.
// Yummy — одностраничное приложение, поэтому адрес и выбранную серию проверяем сами, раз в секунду.
(() => {
  const STATUS = { watching: 'Смотрю', planned: 'В планах', completed: 'Просмотрено', paused: 'На паузе', dropped: 'Брошено' };
  const ORDER = ['watching', 'planned', 'completed', 'paused', 'dropped'];

  const api = (method, path, body) => new Promise((ok) => {
    try { chrome.runtime.sendMessage({ op: 'api', method, path, body }, (r) => ok(r || { ok: false, error: 'Расширение перезапущено: обнови страницу' })); }
    catch { ok({ ok: false, error: 'Расширение обновилось: обнови страницу' }); }
  });

  const slugOf = (p) => {
    const m = /^\/catalog\/item\/([^/?#]+)/.exec(p);
    return m ? decodeURIComponent(m[1]) : null;
  };

  // ---------- Серии на странице Yummy ----------
  // Классы у Yummy случайные, поэтому опираемся на смысл: кнопка-серия с data-selected и числом внутри,
  // рядом их собственная кнопка «Отметить просмотренным».
  const epButtons = () => [...document.querySelectorAll('[role="button"][data-selected]')].filter((e) => /^\d{1,4}$/.test(e.textContent.trim()));
  const epOf = (el) => Number(el.textContent.trim());
  const selectedEp = () => {
    const b = epButtons().find((e) => e.dataset.selected === '1');
    return b ? epOf(b) : null;
  };

  // Отметки просмотренных серий прямо в списке серий Yummy
  const pageStyle = document.createElement('style');
  pageStyle.textContent = `.nya-seen{position:relative!important;background:#ff5a6e22!important;color:#e8435a!important;font-weight:700!important}
    .nya-seen::after{content:"✓";position:absolute;right:3px;top:1px;font-size:10px;line-height:1;color:#ff5a6e;pointer-events:none}
    .nya-part{background-image:linear-gradient(to right,#ff5a6e40 var(--nya-p),transparent var(--nya-p))!important}`;
  (document.head || document.documentElement).appendChild(pageStyle);

  // ---------- Оболочка в Shadow DOM, чтобы стили Yummy не ломали панель и наоборот ----------
  const host = document.createElement('div');
  host.id = 'nya-tracker';
  host.style.cssText = 'position:fixed;right:20px;bottom:84px;z-index:2147483646;display:none';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    :host{all:initial}
    *{box-sizing:border-box;margin:0;font-family:Manrope,Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
    .card{width:324px;padding:18px;border-radius:22px;background:#17141fe6;backdrop-filter:blur(18px) saturate(1.3);-webkit-backdrop-filter:blur(18px) saturate(1.3);
      color:#f4f1fa;border:1px solid #ffffff14;box-shadow:0 24px 60px #00000080;display:flex;flex-direction:column;gap:14px;
      animation:in .35s cubic-bezier(.2,.8,.2,1)}
    .card.nudge{border-color:#ff5a6e80;box-shadow:0 0 0 4px #ff5a6e26,0 24px 60px #00000080}
    @keyframes in{from{opacity:0;transform:translateY(10px)}}
    .top{display:flex;align-items:center;gap:10px}
    .logo{font-weight:800;font-size:18px;letter-spacing:-.03em}.logo b{color:#ff5a6e}
    .sp{flex:1}
    .x{width:30px;height:30px;border-radius:999px;border:0;background:#ffffff12;color:#d6d0e2;cursor:pointer;font-size:16px;line-height:1;display:grid;place-items:center}
    .x:hover{background:#ffffff1f;color:#fff}
    .t{font-weight:700;font-size:15px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    .row{display:flex;align-items:center;gap:8px}
    .chip{height:26px;padding:0 10px;border-radius:999px;background:#ffffff12;font-size:12px;font-weight:700;display:inline-flex;align-items:center;color:#e4deee;white-space:nowrap}
    .chip.on{background:#ff5a6e26;color:#ffd3da}.chip.g{background:#08261a;color:#2fd58a}.chip.y{background:#3a2e0d;color:#ffc94d}
    .ep{font-size:13px;color:#c4bdd3}.ep b{color:#f4f1fa;font-size:15px}
    .bar{height:6px;border-radius:99px;background:#ffffff14;overflow:hidden}.bar i{display:block;height:100%;background:#ff5a6e;border-radius:99px;transition:width .4s cubic-bezier(.2,.8,.2,1)}
    .btn{height:42px;padding:0 16px;border-radius:999px;border:0;cursor:pointer;font-weight:700;font-size:14px;color:#f4f1fa;background:#ffffff17;
      display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:transform .15s,background .15s;white-space:nowrap}
    .btn:hover{background:#ffffff24}.btn:active{transform:scale(.97)}.btn:disabled{opacity:.5;cursor:default}
    .btn.p{background:#ff5a6e;color:#fff}.btn.p:hover{background:#ff6f81}
    .btn.grow{flex:1}.btn.sq{width:42px;padding:0}
    .seg{display:flex;flex-wrap:wrap;gap:6px}
    .seg button{height:30px;padding:0 11px;border-radius:999px;border:0;background:#ffffff0d;color:#d6d0e2;font-size:12px;font-weight:600;cursor:pointer}
    .seg button:hover{background:#ffffff1f;color:#fff}.seg button[aria-checked=true]{background:#ff5a6e26;color:#ffd3da}
    .stars{display:grid;grid-template-columns:repeat(10,1fr);gap:4px}
    .stars button{height:30px;border-radius:9px;border:0;background:#ffffff0d;color:#d6d0e2;font-size:13px;font-weight:700;cursor:pointer;padding:0}
    .stars button:hover{background:#ffc94d;color:#17141f}
    .muted{font-size:13px;color:#c4bdd3;line-height:1.45}.err{font-size:13px;color:#ff8a98;line-height:1.45}
    .hint{font-size:12px;color:#a59fb3}.hint kbd{font:inherit;font-weight:700;color:#d6d0e2;background:#ffffff12;border-radius:6px;padding:1px 6px}
    a.l{color:#ff8a98;font-size:13px;font-weight:600;text-decoration:none}a.l:hover{text-decoration:underline}
    .pill{height:44px;padding:0 16px 0 12px;border-radius:999px;border:1px solid #ffffff14;background:#17141fe6;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
      color:#f4f1fa;font-weight:700;font-size:14px;cursor:pointer;display:flex;align-items:center;gap:8px;box-shadow:0 14px 40px #00000080}
    .pill .dot{width:8px;height:8px;border-radius:99px;background:#ff5a6e}
    .sk{height:14px;border-radius:8px;background:linear-gradient(90deg,#ffffff0d,#ffffff1f,#ffffff0d);background-size:200% 100%;animation:sk 1.2s infinite}
    @keyframes sk{to{background-position:-200% 0}}
    .toast{font-size:13px;color:#2fd58a;font-weight:600;min-height:18px}
  </style><div id="v"></div>`;
  const v = root.getElementById('v');
  (document.body || document.documentElement).appendChild(host);

  let opts = { autoNext: true, marks: true, autoMark: true, resume: true };
  chrome.storage.sync.get(opts).then((o) => { opts = o; paintMarks(); });

  let state = fresh(null);
  function fresh(slug) {
    // sel — серия, открытая сейчас на Yummy; watched — секунд на этой серии при открытой вкладке
    return { slug, data: null, error: null, why: '', site: '', busy: false, note: '', sel: null, watched: {}, nudge: null, autoDone: false, loadedAt: Date.now(),
      play: null, savedAt: 0, autoMarked: {}, hasPlayer: false };
  }
  let collapsed = sessionStorage.getItem('nya-collapsed') === '1';

  const fmt = (x) => { x = Math.max(0, Math.floor(x)); const h = Math.floor(x / 3600), m = Math.floor((x % 3600) / 60), r = x % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0'); };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const totalOf = (a) => a.episodes?.count || a.episodes?.aired || 0;
  const isSingle = (a) => a.kindAlias === 'movie' || totalOf(a) === 1;
  /** Какую серию отметит главная кнопка: открытую на Yummy, если она дальше отмеченной, иначе следующую. */
  function target() {
    const e = state.data?.entry;
    const ep = e?.episode ?? 0;
    return state.sel && state.sel > ep ? state.sel : ep + 1;
  }

  function render() {
    if (!state.slug) { host.style.display = 'none'; return; }
    host.style.display = 'block';
    const d = state.data;
    const e = d?.entry;
    if (collapsed) {
      const lbl = state.nudge ? `Досмотрел ${state.nudge}-ю?` : e ? `${STATUS[e.status]}${e.episode ? ' · ' + e.episode + '-я' : ''}` : 'Nya';
      v.innerHTML = `<button class="pill" data-a="open"><span class="dot"></span>${esc(lbl)}</button>`;
      return;
    }
    let body = '';
    if (state.error === 'setup') {
      body = `<p class="muted">${state.why ? esc(state.why) : 'Подключи расширение к своему аккаунту Nya: нужен адрес сайта и токен из настроек.'}</p>
        <button class="btn p" data-a="options">Подключить</button>`;
    } else if (state.error) {
      body = `<p class="err">${esc(state.error)}</p><button class="btn" data-a="reload">Ещё раз</button>`;
    } else if (!d) {
      body = `<div class="sk" style="width:80%"></div><div class="sk" style="width:50%"></div><div class="sk" style="height:42px;border-radius:99px"></div>`;
    } else {
      const a = d.anime;
      const total = totalOf(a);
      const aired = a.episodes?.aired || total;
      const single = isSingle(a);
      const dis = state.busy ? 'disabled' : '';
      body = `<p class="t">${esc(a.title)}</p>`;
      if (!e) {
        const t = target();
        body += `<p class="muted">Этого тайтла ещё нет в твоём трекере.</p>
          <div class="row">${single
            ? `<button class="btn p grow" data-a="status" data-s="completed" ${dis}>Посмотрел</button>`
            : `<button class="btn p grow" data-a="mark" ${dis}>${state.sel ? `Досмотрел ${t}-ю` : 'Начинаю смотреть'}</button>`}
          <button class="btn" data-a="status" data-s="planned" ${dis}>В планы</button></div>`;
      } else {
        const ep = e.episode;
        const done = e.status === 'completed' || (total && ep >= total);
        const pct = total ? Math.min(100, Math.round((ep / total) * 100)) : 0;
        body += `<div class="row" style="flex-wrap:wrap"><span class="chip ${e.status === 'completed' ? 'g' : 'on'}">${STATUS[e.status]}</span>
          ${single ? '' : `<span class="ep"><b>${ep}</b> из ${total || '?'}${aired && total && aired < total ? ` · вышло ${aired}` : ''}</span>`}
          <span class="sp"></span>${e.score ? `<span class="chip y">★ ${e.score}</span>` : ''}</div>`;
        if (!single && total) body += `<div class="bar"><i style="width:${pct}%"></i></div>`;
        if (!single && state.sel) {
          const s = state.sel;
          const pl = state.play && state.play.ep === s ? state.play : null;
          const saved = !pl && progressFor(s);
          body += `<p class="muted">Открыта <b style="color:#f4f1fa">${s}-я</b>${pl ? ` · ${fmt(pl.t)} из ${fmt(pl.d)}` : saved ? ` · остановился на ${fmt(saved.pos)}` : ''}${s <= ep ? ' · уже отмечена' : s > ep + 1 ? ` · пропустишь ${s - ep - 1 === 1 ? `${ep + 1}-ю` : `${ep + 1}–${s - 1}-ю`}` : ''}</p>`;
        }
        if (single) {
          if (!done) body += `<button class="btn p" data-a="status" data-s="completed" ${dis}>Посмотрел</button>`;
        } else if (!done) {
          const t = target();
          const ahead = aired && t > aired;
          body += `<div class="row"><button class="btn sq" data-a="minus" title="Минус серия" aria-label="Минус серия" ${state.busy || ep <= 0 ? 'disabled' : ''}>−</button>
            <button class="btn p grow" data-a="mark" ${state.busy || ahead ? 'disabled' : ''}>${ahead ? 'Следующая ещё не вышла' : `Досмотрел ${t}-ю`}</button></div>`;
          if (!ahead) body += `<p class="hint"><kbd>Alt</kbd> + <kbd>N</kbd> — отметить, не трогая мышь</p>`;
        }
        if (e.status === 'completed' && !e.score) {
          body += `<p class="muted">Как тебе? Поставь оценку:</p><div class="stars">${Array.from({ length: 10 }, (_, i) => `<button data-a="score" data-n="${i + 1}" ${dis}>${i + 1}</button>`).join('')}</div>`;
        }
        body += `<div class="seg" role="radiogroup" aria-label="Статус">${ORDER.map((s) => `<button role="radio" aria-checked="${e.status === s}" data-a="status" data-s="${s}" ${dis}>${STATUS[s]}</button>`).join('')}</div>`;
      }
      body += `<div class="row"><span class="toast">${esc(state.note)}</span><span class="sp"></span>
        <a class="l" href="${esc(state.site)}/anime/${encodeURIComponent(a.url)}" target="_blank" rel="noreferrer">Открыть в Nya ↗</a></div>`;
    }
    v.innerHTML = `<div class="card${state.nudge ? ' nudge' : ''}" role="region" aria-label="Трекер Nya">
      <div class="top"><span class="logo">nya<b>.</b></span><span class="sp"></span>
        <button class="x" data-a="collapse" title="Свернуть" aria-label="Свернуть">–</button></div>${body}</div>`;
  }

  const progressFor = (n) => state.data?.progress?.find((p) => p.episode === n) || null;

  /** Отметки на сериях в списке Yummy: досмотренные — розовые, начатые — полоска «сколько посмотрел». */
  function paintMarks() {
    const ep = opts.marks ? state.data?.entry?.episode ?? 0 : 0;
    for (const b of epButtons()) {
      const n = epOf(b);
      b.classList.toggle('nya-seen', n <= ep);
      const p = opts.marks && n > ep ? progressFor(n) : null;
      const pct = p && p.dur ? Math.min(100, Math.round((p.pos / p.dur) * 100)) : 0;
      b.classList.toggle('nya-part', pct > 2);
      if (pct > 2) b.style.setProperty('--nya-p', pct + '%'); else b.style.removeProperty('--nya-p');
    }
  }

  // ---------- Плеер: время из фрейма (player.js через background.js) ----------
  function saveProgress(force) {
    const a = state.data?.anime, pl = state.play;
    if (!a || !pl || !(pl.d > 0)) return;
    if (!force && Date.now() - state.savedAt < 20000) return;
    state.savedAt = Date.now();
    const rec = { episode: pl.ep, pos: Math.min(Math.round(pl.t), Math.round(pl.d)), dur: Math.round(pl.d) };
    const list = (state.data.progress || []).filter((p) => p.episode !== rec.episode);
    state.data.progress = [...list, { ...rec, updatedAt: Math.floor(Date.now() / 1000) }];
    api('PUT', '/api/ext/progress', { animeId: a.id, ...rec });
    paintMarks();
  }

  chrome.runtime.onMessage.addListener((m) => {
    if (m?.op !== 'frame-ev' || !state.data) return;
    const a = state.data.anime;
    const single = isSingle(a);
    const ep = single ? 1 : state.sel;
    if (!ep) return;
    state.hasPlayer = true;
    if (m.ev === 'ready') {
      // Продолжить с того места, где остановился в этой серии
      const p = progressFor(ep);
      if (opts.resume && p && p.pos > 30 && p.pos < p.dur * 0.92 && Math.abs(p.dur - m.d) < 120) {
        chrome.runtime.sendMessage({ op: 'to-frames', cmd: { seek: p.pos } });
      }
      return;
    }
    if (m.ev === 'next') {
      const nb = epButtons().find((b) => epOf(b) === ep + 1);
      if (nb) nb.click();
      return;
    }
    if (m.ev === 'progress') {
      state.play = { ep, t: m.t, d: m.d, at: Date.now() };
      saveProgress(m.paused || m.ended);
      // Досмотрел 90 % серии (или до конца) — отмечаем сами
      const e = state.data.entry;
      const done = m.ended || m.t / m.d >= 0.9;
      if (opts.autoMark && done && m.d > 120 && !state.autoMarked[ep] && !state.busy) {
        if (single ? e?.status !== 'completed' : ep > (e?.episode ?? 0)) {
          state.autoMarked[ep] = true;
          if (single) act('PUT', `/api/ext/item/${a.id}`, { status: 'completed' }, () => 'Досмотрено — отмечено само');
          else act('PUT', `/api/ext/item/${a.id}`, { episode: ep }, (x) => x.status === 'completed' ? 'Тайтл досмотрен!' : `${x.episode}-я досмотрена — отмечено само`);
          return;
        }
      }
      if (!collapsed) render();
    }
  });
  window.addEventListener('pagehide', () => saveProgress(true));

  async function load() {
    const slug = state.slug;
    state = fresh(slug);
    render();
    const r = await api('GET', '/api/ext/item/' + encodeURIComponent(slug));
    if (slug !== state.slug) return;
    if (!r.ok) { state.error = r.error === 'setup' || r.status === 401 ? 'setup' : r.error; state.why = r.status === 401 ? r.error : ''; }
    else { state.data = r.data; state.site = r.site; }
    render();
    paintMarks();
  }

  async function act(method, path, body, note) {
    if (!state.data || state.busy) return;
    state.busy = true; render();
    const r = await api(method, path, body);
    state.busy = false;
    if (r.ok) { state.data = { ...state.data, entry: r.data.entry }; state.note = note(r.data.entry); state.nudge = null; }
    else { state.note = ''; state.error = r.status === 401 ? 'setup' : r.error; state.why = r.status === 401 ? r.error : ''; }
    render();
    paintMarks();
    clearTimeout(act.t);
    act.t = setTimeout(() => { state.note = ''; render(); }, 2500);
  }

  function mark() {
    const a = state.data?.anime;
    if (!a) return;
    const e = state.data.entry;
    const t = target();
    const aired = a.episodes?.aired || totalOf(a);
    if (e && aired && t > aired) return;
    if (!e && !state.sel) return act('PUT', `/api/ext/item/${a.id}`, { status: 'watching' }, () => 'Добавлено в «Смотрю»');
    act('PUT', `/api/ext/item/${a.id}`, { episode: t }, (x) => x.status === 'completed' ? 'Тайтл досмотрен!' : `Отмечено: ${x.episode}-я`);
  }

  v.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    const id = state.data?.anime.id;
    if (a === 'open') { collapsed = false; sessionStorage.removeItem('nya-collapsed'); render(); }
    else if (a === 'collapse') { collapsed = true; sessionStorage.setItem('nya-collapsed', '1'); render(); }
    else if (a === 'options') chrome.runtime.sendMessage({ op: 'options' });
    else if (a === 'reload') load();
    else if (a === 'mark') mark();
    else if (a === 'minus') act('PUT', `/api/ext/item/${id}`, { episode: state.data.entry.episode - 1 }, (e) => `Теперь ${e.episode}-я`);
    else if (a === 'score') act('PUT', `/api/ext/item/${id}`, { score: Number(b.dataset.n) }, (e) => `Оценка: ${e.score}`);
    else if (a === 'status') act('PUT', `/api/ext/item/${id}`, { status: b.dataset.s }, (e) => 'Статус: ' + STATUS[e.status].toLowerCase());
  });

  // Alt+N — отметить серию с клавиатуры (на Mac Option+N). В полях ввода не перехватываем.
  document.addEventListener('keydown', (ev) => {
    if (!state.slug || !ev.altKey || ev.ctrlKey || ev.metaKey || ev.code !== 'KeyN') return;
    const t = ev.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    ev.preventDefault();
    if (state.data && !isSingle(state.data.anime)) mark();
  }, true);

  // Нажал на Yummy «Отметить просмотренным» у серии дальше нашей — переносим отметку в Nya
  document.addEventListener('click', (ev) => {
    const btn = ev.target.closest?.('button[aria-label="Отметить просмотренным"]');
    if (!btn || !state.data) return;
    const epEl = [...btn.parentElement.children].find((x) => x.matches?.('[role="button"][data-selected]'));
    const n = epEl ? epOf(epEl) : 0;
    const e = state.data.entry;
    if (n && n > (e?.episode ?? 0)) act('PUT', `/api/ext/item/${state.data.anime.id}`, { episode: n }, (x) => `Отмечено и в Nya: ${x.episode}-я`);
  }, true);

  // Если настройки поменяли в другой вкладке — перечитываем
  chrome.storage.onChanged.addListener((ch) => {
    if (ch.autoNext || ch.marks || ch.autoMark || ch.resume) { for (const k of Object.keys(ch)) opts[k] = ch[k].newValue; paintMarks(); }
    if ((ch.site || ch.token) && state.slug) load();
  });

  function tick() {
    const slug = slugOf(location.pathname);
    if (slug !== state.slug) {
      state = fresh(slug);
      if (slug) load(); else render();
      return;
    }
    if (!slug || !state.data) return;
    const a = state.data.anime;
    const e = state.data.entry;
    const btns = epButtons();

    // Список серий перерисовался (сменили озвучку) — точки ставим заново
    if (btns.length && opts.marks && e?.episode && !btns.some((b) => b.classList.contains('nya-seen'))) paintMarks();

    // Продолжить с того места: в первые 20 секунд сами открываем следующую неотмеченную серию
    if (opts.autoNext && !state.autoDone && btns.length && e && (e.status === 'watching' || e.status === 'paused') && Date.now() - state.loadedAt < 20000) {
      const next = btns.find((b) => epOf(b) === e.episode + 1);
      if (next) {
        state.autoDone = true;
        if (next.dataset.selected !== '1') { next.click(); state.note = `Открыл ${e.episode + 1}-ю — продолжай`; }
      }
    }

    const sel = selectedEp();
    if (sel !== state.sel) { saveProgress(true); state.play = null; state.sel = sel; state.autoDone = true; render(); }

    // Сколько смотришь открытую серию; к концу серии мягко предлагаем отметить
    if (sel && !state.hasPlayer && document.visibilityState === 'visible' && !isSingle(a)) {
      state.watched[sel] = (state.watched[sel] || 0) + 1;
      const need = (a.durationMin || 24) * 60 * 0.8;
      if (state.watched[sel] >= need && sel > (e?.episode ?? 0) && state.nudge !== sel && !state.nudged?.[sel]) {
        state.nudge = sel;
        state.nudged = { ...state.nudged, [sel]: true };
        render();
      }
    }
  }
  tick();
  setInterval(tick, 1000);
})();
