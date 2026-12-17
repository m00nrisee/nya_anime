// Запросы к Nya идут отсюда, а не со страницы Yummy: токен не попадает в код чужого сайта.
const cfg = () => chrome.storage.sync.get({ site: '', token: '' });

async function call({ method = 'GET', path, body }) {
  const { site, token } = await cfg();
  if (!site || !token) return { ok: false, status: 0, error: 'setup' };
  let res;
  try {
    res = await fetch(site.replace(/\/+$/, '') + path, {
      method,
      headers: { authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    return { ok: false, status: 0, error: 'Nya не отвечает. Проверь интернет или адрес сайта в настройках.' };
  }
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) return { ok: false, status: res.status, error: data?.error || 'Ошибка ' + res.status };
  if (path.startsWith('/api/ext/item/') && method !== 'GET') refreshBadge();
  return { ok: true, data, site: site.replace(/\/+$/, '') };
}

/** Число тайтлов из «Смотрю», где вышла неотмеченная серия — на значке расширения. */
async function refreshBadge() {
  const r = await call({ path: '/api/ext/list' }).catch(() => null);
  if (!r?.ok) { chrome.action.setBadgeText({ text: '' }); return; }
  const n = r.data.items.filter((x) => x.status === 'watching' && x.aired && x.episode < x.aired).length;
  chrome.action.setBadgeBackgroundColor({ color: '#ff5a6e' });
  chrome.action.setBadgeText({ text: n ? String(n) : '' });
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.op === 'api') { call(msg).then(reply); return true; }
  if (msg?.op === 'options') { chrome.runtime.openOptionsPage(); return false; }
  if (msg?.op === 'badge') { refreshBadge(); return false; }
  // Плеер (фрейм) → панель на странице той же вкладки
  if (msg?.op === 'frame' && _sender.tab) { chrome.tabs.sendMessage(_sender.tab.id, { ...msg, op: 'frame-ev' }, { frameId: 0 }).catch(() => {}); return false; }
  // Панель → плееры во всех фреймах вкладки
  if (msg?.op === 'to-frames' && _sender.tab) { chrome.tabs.sendMessage(_sender.tab.id, { ...msg.cmd, op: 'nya-cmd' }).catch(() => {}); return false; }
  return false;
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.alarms.create('badge', { periodInMinutes: 30 });
  if (reason === 'install') chrome.runtime.openOptionsPage();
  refreshBadge();
});
chrome.runtime.onStartup.addListener(refreshBadge);
chrome.alarms.onAlarm.addListener((a) => a.name === 'badge' && refreshBadge());
chrome.storage.onChanged.addListener((ch) => (ch.site || ch.token) && refreshBadge());
