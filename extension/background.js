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
  return { ok: true, data, site: site.replace(/\/+$/, '') };
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.op === 'api') { call(msg).then(reply); return true; }
  if (msg?.op === 'options') { chrome.runtime.openOptionsPage(); return false; }
  return false;
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
});
