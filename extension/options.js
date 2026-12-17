const $ = (id) => document.getElementById(id);
const msg = (t, ok) => { $('msg').textContent = t; $('msg').className = ok ? 'ok' : 'bad'; };

chrome.storage.sync.get({ site: '', token: '', autoNext: true, marks: true, autoMark: true, resume: true, autoNextEp: true, playerTools: true }).then((o) => {
  $('site').value = o.site || 'https://nyani.uk';
  $('token').value = o.token;
  $('autoNext').checked = o.autoNext;
  for (const k of ['marks', 'autoMark', 'resume', 'autoNextEp', 'playerTools']) $(k).checked = o[k];
});
// Переключатели сохраняются сразу
for (const k of ['autoNext', 'marks', 'autoMark', 'resume', 'autoNextEp', 'playerTools']) $(k).onchange = () => chrome.storage.sync.set({ [k]: $(k).checked });

$('save').onclick = async () => {
  let site = $('site').value.trim().replace(/\/+$/, '');
  const token = $('token').value.trim();
  if (site && !/^https?:\/\//.test(site)) site = 'https://' + site;
  try { site = new URL(site).origin; } catch { return msg('Адрес сайта не похож на ссылку', false); }
  if (!/^nya_[0-9a-f]{40,}$/i.test(token)) return msg('Токен начинается с nya_ — скопируй его целиком из настроек Nya', false);
  $('site').value = site;
  await chrome.storage.sync.set({ site, token });
  msg('Проверяю…', true);
  const r = await chrome.runtime.sendMessage({ op: 'api', path: '/api/ext/me' });
  if (r?.ok) msg(`Готово, ${r.data.name}! Открой любой тайтл на Yummy Anime.`, true);
  else msg(r?.error || 'Не получилось проверить', false);
};

$('clear').onclick = async () => {
  await chrome.storage.sync.set({ site: '', token: '' });
  $('token').value = '';
  msg('Отключено', true);
};
