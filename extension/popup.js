const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const YUMMY = (url) => 'https://ru.yummy-ani.me/catalog/item/' + encodeURIComponent(url);
const open = (url) => { chrome.tabs.create({ url }); window.close(); };

$('opt').onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };

const fmt = (x) => { x = Math.max(0, Math.floor(x)); const m = Math.floor(x / 60), r = x % 60; return m + ':' + String(r).padStart(2, '0'); };

function line(x) {
  if (x.resume) return { text: `Остановился: ${x.resume.episode}-я, ${fmt(x.resume.pos)} из ${fmt(x.resume.dur)}`, fresh: true };
  const left = x.aired ? x.aired - x.episode : 0;
  if (x.status === 'paused') return { text: `На паузе · ${x.episode} из ${x.total || '?'}`, fresh: false };
  if (left > 1 && x.aired < (x.total || Infinity)) return { text: `${left} новых · дальше ${x.episode + 1}-я`, fresh: true };
  if (left >= 1) return { text: `Можно смотреть ${x.episode + 1}-ю`, fresh: true };
  return { text: x.total && x.episode >= x.total ? 'Досмотрено' : `${x.episode} из ${x.total || '?'} · ждём ${x.episode + 1}-ю`, fresh: false };
}

chrome.runtime.sendMessage({ op: 'api', path: '/api/ext/list' }).then((r) => {
  const m = $('m');
  if (!r?.ok) {
    const setup = r?.error === 'setup' || r?.status === 401;
    m.innerHTML = `<p class="msg">${setup ? 'Подключи расширение к аккаунту Nya: адрес сайта и токен из настроек сайта.' : esc(r?.error || 'Nya не отвечает')}<br>
      <button id="go">${setup ? 'Подключить' : 'Настройки'}</button></p>`;
    $('go').onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };
    $('site').disabled = true;
    return;
  }
  $('site').onclick = () => open(r.site + '/tracker');
  // Сначала то, где есть что смотреть, потом остальное по свежести
  const items = r.data.items.map((x) => ({ ...x, l: line(x) })).sort((a, b) => Number(b.l.fresh) - Number(a.l.fresh) || b.updatedAt - a.updatedAt);
  if (!items.length) { m.innerHTML = '<p class="msg">В «Смотрю» пока пусто. Открой тайтл на Yummy и нажми «Начинаю смотреть» в панели Nya.</p>'; return; }
  m.innerHTML = `<h2>Продолжить смотреть</h2><ul>${items.map((x) => {
    const pct = x.total ? Math.min(100, Math.round((x.episode / x.total) * 100)) : 0;
    return `<li><a href="#" data-url="${esc(x.url)}"><img src="${esc(x.poster || '')}" alt="" loading="lazy">
      <span style="min-width:0;flex:1"><span class="t">${esc(x.title)}</span><span class="s ${x.l.fresh ? 'new' : ''}" style="display:block">${esc(x.l.text)}</span>
      ${x.total ? `<span class="bar" style="display:block"><i style="width:${pct}%"></i></span>` : ''}</span></a></li>`;
  }).join('')}</ul>`;
  m.querySelectorAll('a[data-url]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); open(YUMMY(a.dataset.url)); }));
  chrome.runtime.sendMessage({ op: 'badge' });
});
