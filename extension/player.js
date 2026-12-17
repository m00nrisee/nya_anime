// Nya внутри плеера Yummy (iframe Alloha, Kodik и других).
// Работает только во фреймах, которые открыты на странице Yummy Anime: на остальных сайтах сразу выходит.
// Видео не трогает и никуда не отправляет: только читает время, ставит на паузу/перематывает по твоей кнопке
// и сообщает время панели Nya на странице.
(() => {
  if (window.top === window) return;
  const fromYummy = [...(location.ancestorOrigins || [])].some((o) => {
    try { return /(^|\.)yummy-?ani\.me$/.test(new URL(o).hostname); } catch { return false; }
  });
  if (!fromYummy) return;

  let opts = { resume: true, playerTools: true, autoNextEp: true };
  chrome.storage.sync.get(opts).then((o) => (opts = o));
  chrome.storage.onChanged.addListener((ch) => { for (const k of Object.keys(ch)) if (k in opts) opts[k] = ch[k].newValue; });

  const send = (msg) => { try { chrome.runtime.sendMessage({ op: 'frame', ...msg }).catch(() => {}); } catch { /* расширение перезапущено */ } };
  const fmt = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

  // ---------- Слой поверх плеера ----------
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    *{box-sizing:border-box;margin:0;font-family:Manrope,Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
    .box{position:absolute;display:flex;gap:8px;align-items:center;pointer-events:auto;animation:in .3s cubic-bezier(.2,.8,.2,1)}
    @keyframes in{from{opacity:0;transform:translateY(6px)}}
    .tl{top:14px;left:14px}.tr{top:14px;right:14px}.br{right:16px;bottom:72px}
    .card{background:#17141ff2;color:#f4f1fa;border:1px solid #ffffff1f;border-radius:16px;
      padding:10px 12px;font-size:14px;font-weight:600;display:flex;gap:10px;align-items:center;box-shadow:0 12px 30px #00000080}
    .logo{font-weight:800;letter-spacing:-.03em}.logo b{color:#ff5a6e}
    button{height:34px;padding:0 14px;border-radius:999px;border:0;cursor:pointer;font:inherit;font-size:13px;font-weight:700;color:#f4f1fa;background:#ffffff1f}
    button:hover{background:#ffffff33}
    button.p{background:#ff5a6e;color:#fff}button.p:hover{background:#ff6f81}
    .rate{font-size:22px;font-weight:800;padding:10px 16px}
    .ring{width:22px;height:22px}
  </style><div id="v"></div>`;
  const v = root.getElementById('v');
  const mount = () => { const p = document.fullscreenElement || document.body || document.documentElement; if (p && host.parentNode !== p) p.appendChild(host); };
  document.addEventListener('fullscreenchange', mount);

  const ui = { resume: null, skip: false, next: null, rate: null };
  let rateTimer, nextTimer;
  function render() {
    mount();
    let h = '';
    if (ui.resume) {
      h += `<div class="box tl"><div class="card"><span class="logo">nya<b>.</b></span><span>Продолжаю с ${fmt(ui.resume.pos)}</span>
        <button data-a="restart">С начала</button><button data-a="hide-resume">✕</button></div></div>`;
    }
    if (ui.rate) h += `<div class="box tr"><div class="card rate">${ui.rate}×</div></div>`;
    if (ui.next) {
      h += `<div class="box br"><div class="card"><span>${ui.next.left > 0 ? `Следующая серия через ${ui.next.left}` : 'Серия закончилась'}</span>
        <button class="p" data-a="next">Следующая ›</button>${ui.next.left > 0 ? '<button data-a="stay">Остаться</button>' : ''}</div></div>`;
    } else if (ui.skip) {
      h += `<div class="box br"><button class="p" data-a="skip" title="Перемотать на 85 секунд вперёд">Пропустить опенинг ›</button></div>`;
    }
    v.innerHTML = h;
  }
  v.addEventListener('click', (ev) => {
    const a = ev.target.closest('[data-a]')?.dataset.a;
    if (!a || !video) return;
    if (a === 'restart') { video.currentTime = 0; ui.resume = null; }
    else if (a === 'hide-resume') ui.resume = null;
    else if (a === 'skip') { video.currentTime = Math.min(video.duration - 5, video.currentTime + 85); ui.skip = false; skipUsed = true; }
    else if (a === 'next') { clearInterval(nextTimer); ui.next = null; send({ ev: 'next' }); }
    else if (a === 'stay') { clearInterval(nextTimer); ui.next = { left: 0 }; }
    render();
  });

  // ---------- Видео ----------
  let video = null, lastSent = 0, skipUsed = false;
  // Серия — только длинное видео: реклама и заставки (короче 2 минут) не трогаем
  const isEpisode = (el) => el && el.duration > 120 && isFinite(el.duration);
  // Перематываем на сохранённую минуту один раз на источник видео, сколько бы раз плеер его ни пересоздавал
  const resumedSrc = new Set();
  const known = new WeakSet();
  const report = (force) => {
    if (!isEpisode(video)) return;
    const now = Date.now();
    if (!force && now - lastSent < 5000) return;
    lastSent = now;
    send({ ev: 'progress', t: video.currentTime, d: video.duration, ended: video.ended, paused: video.paused });
  };

  function attach(el) {
    video = el; lastSent = 0;
    if (known.has(el)) return; // обработчики уже стоят — ничего не сбрасываем
    known.add(el);
    skipUsed = false; ui.resume = null; ui.next = null; ui.skip = false; clearInterval(nextTimer);
    const ready = () => { if (video === el && isEpisode(el) && !resumedSrc.has(el.currentSrc || el.src)) send({ ev: 'ready', d: el.duration }); };
    el.addEventListener('loadedmetadata', ready);
    if (el.readyState >= 1) ready();
    el.addEventListener('timeupdate', () => {
      if (video !== el) return;
      report(false);
      // Кнопка пропуска опенинга — в первые 4 минуты, пока не нажали
      const showSkip = opts.playerTools && !skipUsed && el.currentTime > 3 && el.currentTime < 240 && el.duration > 600;
      if (showSkip === ui.skip) return;
      ui.skip = showSkip; render();
    });
    el.addEventListener('pause', () => video === el && report(true));
    el.addEventListener('seeked', () => video === el && report(true));
    el.addEventListener('ended', () => {
      if (video !== el || !isEpisode(el)) return;
      report(true);
      if (!opts.autoNextEp) { ui.next = { left: 0 }; render(); return; }
      ui.next = { left: 6 };
      render();
      clearInterval(nextTimer);
      nextTimer = setInterval(() => {
        if (!ui.next || ui.next.left <= 0) return clearInterval(nextTimer);
        ui.next.left -= 1;
        if (ui.next.left === 0) { clearInterval(nextTimer); ui.next = null; send({ ev: 'next' }); }
        render();
      }, 1000);
    });
    el.addEventListener('play', () => { if (ui.next) { ui.next = null; clearInterval(nextTimer); render(); } });
  }

  // Плееры создают <video> не сразу и меняют его при смене серии — проверяем раз в 2 секунды.
  // Текущее видео не меняем, пока оно на странице и играет: иначе прыгали бы между рекламой и серией.
  function pick() {
    const vids = [...document.querySelectorAll('video')];
    if (!vids.length) return null;
    if (video && video.isConnected && (!video.paused || vids.length === 1)) return video;
    return vids.find((v) => !v.paused && isEpisode(v)) || vids.filter(isEpisode).sort((a, b) => b.duration - a.duration)[0] || (video?.isConnected ? video : vids[0]);
  }
  setInterval(() => {
    const el = pick();
    if (el && el !== video) attach(el);
  }, 2000);
  window.addEventListener('pagehide', () => report(true));

  // Скорость: [ и ] (Shift+, / Shift+. тоже), \ — обычная
  document.addEventListener('keydown', (ev) => {
    if (!video || !opts.playerTools || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const t = ev.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const steps = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    let i = steps.indexOf(video.playbackRate); if (i < 0) i = 2;
    let r = null;
    if (ev.key === ']' || ev.key === '>') r = steps[Math.min(steps.length - 1, i + 1)];
    else if (ev.key === '[' || ev.key === '<') r = steps[Math.max(0, i - 1)];
    else if (ev.key === '\\') r = 1;
    if (r === null) return;
    ev.preventDefault(); ev.stopPropagation();
    video.playbackRate = r;
    ui.rate = r; render();
    clearTimeout(rateTimer); rateTimer = setTimeout(() => { ui.rate = null; render(); }, 1200);
  }, true);

  // Команды от панели Nya на странице
  chrome.runtime.onMessage.addListener((m) => {
    if (m?.op !== 'nya-cmd' || !video) return;
    const src = video.currentSrc || video.src;
    if (m.seek && opts.resume && isEpisode(video) && !resumedSrc.has(src) && video.currentTime < 20) {
      resumedSrc.add(src);
      video.currentTime = m.seek;
      ui.resume = { pos: m.seek };
      render();
      setTimeout(() => { if (ui.resume) { ui.resume = null; render(); } }, 9000);
    }
  });
})();
