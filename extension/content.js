// Панель Nya на странице тайтла Yummy Anime.
// Yummy — одностраничное приложение, поэтому адрес проверяем сами, а не ждём перезагрузки.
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

  // ---------- Оболочка в Shadow DOM, чтобы стили Yummy не ломали панель и наоборот ----------
  const host = document.createElement('div');
  host.id = 'nya-tracker';
  host.style.cssText = 'position:fixed;right:20px;bottom:84px;z-index:2147483646;display:none';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    :host{all:initial}
    *{box-sizing:border-box;margin:0;font-family:Manrope,Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
    .card{width:320px;padding:18px;border-radius:22px;background:#17141fe6;backdrop-filter:blur(18px) saturate(1.3);-webkit-backdrop-filter:blur(18px) saturate(1.3);
      color:#f4f1fa;border:1px solid #ffffff14;box-shadow:0 24px 60px #00000080;display:flex;flex-direction:column;gap:14px;
      animation:in .35s cubic-bezier(.2,.8,.2,1)}
    @keyframes in{from{opacity:0;transform:translateY(10px)}}
    .top{display:flex;align-items:center;gap:10px}
    .logo{font-weight:800;font-size:18px;letter-spacing:-.03em}.logo b{color:#ff5a6e}
    .sp{flex:1}
    .x{width:30px;height:30px;border-radius:999px;border:0;background:#ffffff12;color:#d6d0e2;cursor:pointer;font-size:16px;line-height:1;display:grid;place-items:center}
    .x:hover{background:#ffffff1f;color:#fff}
    .t{font-weight:700;font-size:15px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    .row{display:flex;align-items:center;gap:8px}
    .chip{height:26px;padding:0 10px;border-radius:999px;background:#ffffff12;font-size:12px;font-weight:700;display:inline-flex;align-items:center;color:#e4deee}
    .chip.on{background:#ff5a6e26;color:#ffd3da}.chip.g{background:#08261a;color:#2fd58a}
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
    .muted{font-size:13px;color:#c4bdd3;line-height:1.45}.err{font-size:13px;color:#ff8a98;line-height:1.45}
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

  let state = { slug: null, data: null, error: null, site: '', busy: false, note: '' };
  let collapsed = sessionStorage.getItem('nya-collapsed') === '1';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function render() {
    if (!state.slug) { host.style.display = 'none'; return; }
    host.style.display = 'block';
    const d = state.data;
    const e = d?.entry;
    if (collapsed) {
      const lbl = e ? `${STATUS[e.status]}${e.episode ? ' · ' + e.episode + '-я' : ''}` : 'Nya';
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
      const total = a.episodes?.count || a.episodes?.aired || 0;
      const aired = a.episodes?.aired || total;
      const single = total === 1;
      body = `<p class="t">${esc(a.title)}</p>`;
      if (!e) {
        body += `<p class="muted">Этого тайтла ещё нет в твоём трекере.</p>
          <div class="row"><button class="btn p grow" data-a="start" ${state.busy ? 'disabled' : ''}>Начинаю смотреть</button>
          <button class="btn" data-a="plan" ${state.busy ? 'disabled' : ''}>В планы</button></div>`;
      } else {
        const ep = e.episode;
        const next = ep + 1;
        const done = e.status === 'completed' || (total && ep >= total);
        const pct = total ? Math.min(100, Math.round((ep / total) * 100)) : 0;
        body += `<div class="row"><span class="chip ${e.status === 'completed' ? 'g' : 'on'}">${STATUS[e.status]}</span>
          ${single ? '' : `<span class="ep"><b>${ep}</b> из ${total || '?'}${aired && total && aired < total ? ` · вышло ${aired}` : ''}</span>`}</div>`;
        if (!single && total) body += `<div class="bar"><i style="width:${pct}%"></i></div>`;
        if (single) {
          body += done ? '' : `<button class="btn p" data-a="status" data-s="completed" ${state.busy ? 'disabled' : ''}>Посмотрел</button>`;
        } else if (!done) {
          const ahead = aired && next > aired;
          body += `<div class="row"><button class="btn sq" data-a="minus" title="Минус серия" aria-label="Минус серия" ${state.busy || ep <= 0 ? 'disabled' : ''}>−</button>
            <button class="btn p grow" data-a="plus" ${state.busy || ahead ? 'disabled' : ''}>${ahead ? 'Следующая ещё не вышла' : `Досмотрел ${next}-ю`}</button></div>`;
        }
        body += `<div class="seg" role="radiogroup" aria-label="Статус">${ORDER.map((s) => `<button role="radio" aria-checked="${e.status === s}" data-a="status" data-s="${s}" ${state.busy ? 'disabled' : ''}>${STATUS[s]}</button>`).join('')}</div>`;
      }
      body += `<div class="row"><span class="toast">${esc(state.note)}</span><span class="sp"></span>
        <a class="l" href="${esc(state.site)}/anime/${encodeURIComponent(a.url)}" target="_blank" rel="noreferrer">Открыть в Nya ↗</a></div>`;
    }
    v.innerHTML = `<div class="card" role="region" aria-label="Трекер Nya">
      <div class="top"><span class="logo">nya<b>.</b></span><span class="sp"></span>
        <button class="x" data-a="collapse" title="Свернуть" aria-label="Свернуть">–</button></div>${body}</div>`;
  }

  async function load() {
    const slug = state.slug;
    state = { ...state, data: null, error: null, note: '' };
    render();
    const r = await api('GET', '/api/ext/item/' + encodeURIComponent(slug));
    if (slug !== state.slug) return;
    if (!r.ok) { state.error = r.error === 'setup' || r.status === 401 ? 'setup' : r.error; state.why = r.status === 401 ? r.error : ''; }
    else { state.data = r.data; state.site = r.site; }
    render();
  }

  async function act(method, path, body, note) {
    if (!state.data) return;
    state.busy = true; render();
    const r = await api(method, path, body);
    state.busy = false;
    if (r.ok) { state.data = { ...state.data, entry: r.data.entry }; state.note = note(r.data.entry); }
    else { state.note = ''; state.error = r.status === 401 ? 'setup' : r.error; state.why = r.status === 401 ? r.error : ''; }
    render();
    clearTimeout(act.t);
    act.t = setTimeout(() => { state.note = ''; render(); }, 2500);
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
    else if (a === 'plus') act('POST', `/api/ext/item/${id}/plus`, undefined, (e) => e.status === 'completed' ? 'Тайтл досмотрен!' : `Отмечено: ${e.episode}-я`);
    else if (a === 'minus') act('PUT', `/api/ext/item/${id}`, { episode: state.data.entry.episode - 1 }, (e) => `Теперь ${e.episode}-я`);
    else if (a === 'start') act('PUT', `/api/ext/item/${id}`, { status: 'watching' }, () => 'Добавлено в «Смотрю»');
    else if (a === 'plan') act('PUT', `/api/ext/item/${id}`, { status: 'planned' }, () => 'Добавлено в планы');
    else if (a === 'status') act('PUT', `/api/ext/item/${id}`, { status: b.dataset.s }, (e) => 'Статус: ' + STATUS[e.status].toLowerCase());
  });

  // Если настройки поменяли в другой вкладке — перечитываем
  chrome.storage.onChanged.addListener(() => { if (state.slug) load(); });

  function check() {
    const slug = slugOf(location.pathname);
    if (slug === state.slug) return;
    state.slug = slug;
    if (slug) load(); else render();
  }
  check();
  setInterval(check, 800);
})();
