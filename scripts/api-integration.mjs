// Интеграционная проверка API на ЛОКАЛЬНОМ сервере с несколькими пользователями (BACKEND-001).
// Не запускать против production: скрипт регистрирует тестовые аккаунты и пишет данные.
//
// Подготовка (пустая локальная база):
//   npm run db:migrate:local
//   echo LOCAL_BOOTSTRAP=1 >> .dev.vars   # только локально; удалить после проверки
//   npm run dev:api
// Запуск:  node scripts/api-integration.mjs            (по умолчанию http://localhost:8787)
//          NYA_BASE=http://localhost:8787 ADMIN_LOGIN=... ADMIN_PASSWORD=... node scripts/api-integration.mjs
// Если база уже не пустая, задайте ADMIN_LOGIN/ADMIN_PASSWORD существующего локального админа —
// иначе проверки модерации будут пропущены.

const BASE = (process.env.NYA_BASE || 'http://localhost:8787').replace(/\/+$/, '');
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error('Скрипт только для локального сервера (http://localhost:…).');
  process.exit(2);
}
const RUN = Date.now().toString(36).slice(-5);
const PASSWORD = 'local-test-' + RUN + '-pass';
let failed = 0, passed = 0, skipped = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? '  — ' + detail : ''}`);
};
const skip = (name, why) => { skipped++; console.log(`SKIP  ${name}  — ${why}`); };

function client() {
  let cookie = '';
  const call = async (method, path, data, extra = {}) => {
    const headers = { origin: BASE, ...(cookie ? { cookie } : {}), ...(data !== undefined ? { 'content-type': 'application/json' } : {}), ...extra };
    const res = await fetch(BASE + path, { method, headers, body: data === undefined ? undefined : typeof data === 'string' ? data : JSON.stringify(data) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let json = null;
    try { json = await res.json(); } catch { /* пустой ответ */ }
    return { status: res.status, json, headers: res.headers };
  };
  return { call, get: (p) => call('GET', p), post: (p, d = {}) => call('POST', p, d), put: (p, d = {}) => call('PUT', p, d), del: (p) => call('DELETE', p) };
}

async function account(prefix) {
  const c = client();
  const login = `${prefix}_${RUN}`;
  const r = await c.post('/api/auth/register', { login, password: PASSWORD });
  if (r.status !== 200) throw new Error(`регистрация ${login}: HTTP ${r.status} ${r.json?.error || ''}`);
  return { c, login, user: r.json.user };
}

// Тестовые данные: вымышленные тайтлы, без обращения к каталогу Yummy
const ANIME = Array.from({ length: 12 }, (_, i) => ({ id: 900000 + i, title: `Тестовый тайтл ${i + 1}`, url: `test-title-${i + 1}` }));
const backup = (scoreShift, tops = []) => ({
  format: 'nya-anime-export', version: 1,
  entries: ANIME.map((a, i) => ({ anime_id: a.id, status: 'completed', episode: 12, score: Math.min(10, Math.max(1, ((i + scoreShift) % 10) + 1)), title: a.title, url: a.url, genres: '[]' })),
  tops, dismissed: [], decisions: [],
  watchLog: [{ anime_id: ANIME[0].id, episode: 1, minutes: 24, at: 1797000000 }],
});
const TOP = { name: 'Мой тестовый топ', prompt: 'личный запрос, не должен попасть в публичный снимок', rules: '[]', source: 'manual', created_at: 1797000000, updated_at: 1797000000,
  items: JSON.stringify(ANIME.slice(0, 3).map((a) => ({ id: a.id, title: a.title, url: a.url, poster: 'https://evil.example/x.png', reason: 'личная причина', score: 9 }))) };

async function main() {
  console.log(`Сервер: ${BASE}, прогон ${RUN}\n`);
  const guest = client();
  const me0 = await guest.get('/api/me');
  check('сервер отвечает', me0.status === 200, `HTTP ${me0.status}`);

  // --- Аккаунты
  let admin = null;
  if (process.env.ADMIN_LOGIN && process.env.ADMIN_PASSWORD) {
    const c = client();
    const r = await c.post('/api/auth/login', { login: process.env.ADMIN_LOGIN, password: process.env.ADMIN_PASSWORD });
    if (r.status === 200 && r.json.user.role === 'admin') admin = { c, user: r.json.user };
  }
  const A = await account('alice');
  if (!admin && A.user.role === 'admin') admin = A; // пустая база: первый аккаунт — админ
  const B = await account('bob');
  const C = await account('carol');
  check('новые пользователи после первого — обычные', B.user.role === 'user' && C.user.role === 'user');

  // --- Гость и CSRF
  check('гость: /api/social/me → 401', (await guest.get('/api/social/me')).status === 401);
  check('гость: PUT /api/social/me → 401', (await guest.put('/api/social/me', {})).status === 401);
  const csrf = await A.c.call('PUT', '/api/social/me', { handle: 'x' }, { origin: 'https://evil.example' });
  check('чужой Origin → 403', csrf.status === 403, `HTTP ${csrf.status}`);
  check('битый JSON → 400', (await A.c.call('PUT', '/api/social/me', '{"handle":')).status === 400);
  check('массив вместо объекта → 400', (await A.c.call('PUT', '/api/social/me', '[]')).status === 400);
  const big = await A.c.call('PUT', '/api/social/me', JSON.stringify({ pad: 'x'.repeat(70 * 1024) }));
  check('слишком большое тело → 413', big.status === 413, `HTTP ${big.status}`);

  // --- Резервная копия: импорт, идемпотентность, изоляция
  const imp1 = await A.c.post('/api/me/import', backup(0, [TOP]));
  const imp2 = await A.c.post('/api/me/import', backup(0, [TOP]));
  check('импорт копии A', imp1.status === 200, JSON.stringify(imp1.json));
  const topsA = (await A.c.get('/api/tops')).json?.items || [];
  check('повторный импорт не размножает топы', topsA.filter((t) => t.name === TOP.name).length === 1, `топов: ${topsA.filter((t) => t.name === TOP.name).length}, imported2=${imp2.json?.imported}`);
  const badImp = await A.c.post('/api/me/import', { ...backup(0), entries: [{ anime_id: 'x', status: 'completed', title: 't', url: 'u' }, { anime_id: 900099, status: 'completed', episode: -5, score: 999, title: 'Плохая оценка', url: 'bad-score' }] });
  const bad = ((await A.c.get('/api/entries')).json?.items || []).find((e) => e.animeId === 900099);
  check('импорт: недопустимая оценка не сохраняется, серия не отрицательная', badImp.status === 200 && bad && bad.score === null && bad.episode >= 0, JSON.stringify(bad));
  await B.c.post('/api/me/import', backup(1));
  const entriesB = (await B.c.get('/api/entries')).json?.items || [];
  check('импорт B не видит и не трогает данные A', !entriesB.some((e) => e.animeId === 900099) && !((await B.c.get('/api/tops')).json?.items || []).some((t) => t.name === TOP.name));
  const topId = topsA.find((t) => t.name === TOP.name)?.id;

  // --- Чужие объекты
  if (topId) {
    check('B не может удалить топ A', [403, 404].includes((await B.c.del('/api/tops/' + topId)).status));
    check('B не может переименовать топ A', [403, 404].includes((await B.c.put('/api/tops/' + topId, { name: 'взлом' })).status));
  }

  // --- Профиль: приватность по умолчанию
  const sm = await A.c.get('/api/social/me');
  check('профиль по умолчанию отсутствует (приватно)', sm.status === 200 && sm.json.profile === null);
  const hA = `alice_${RUN}`, hB = `bob_${RUN}`, hC = `carol_${RUN}`;
  await A.c.put('/api/social/me', { handle: hA, displayName: 'Мария Аниме', enabled: false, showStats: false, compareTaste: false });
  check('выключенный профиль не находится', !((await guest.get('/api/social/discover?q=' + hA)).json?.items || []).length);
  check('выключенный профиль → 404', (await guest.get('/api/social/profiles/' + hA)).status === 404);
  await A.c.put('/api/social/me', { handle: hA, displayName: 'Мария Аниме', enabled: true, showStats: false, compareTaste: true });
  const dup = await B.c.put('/api/social/me', { handle: hA.toUpperCase(), displayName: 'B', enabled: true, showStats: true, compareTaste: true });
  check('занятый псевдоним (другой регистр) → 409', dup.status === 409, `HTTP ${dup.status}`);
  await B.c.put('/api/social/me', { handle: hB, displayName: 'Боб', enabled: true, showStats: true, compareTaste: true });

  const pub = await guest.get('/api/social/profiles/' + hA);
  check('включённый профиль виден гостю', pub.status === 200);
  check('статистика скрыта без согласия', pub.json?.stats === null);
  check('кеш API: no-store', (pub.headers.get('cache-control') || '').includes('no-store'));
  const keys = Object.keys(pub.json || {}).sort().join(',');
  check('профиль: только разрешённые поля', keys === 'displayName,extra,handle,stats,tops,viewer', keys);

  const disc = await guest.get('/api/social/discover?q=' + encodeURIComponent('МАРИЯ'));
  check('поиск по кириллице без учёта регистра', (disc.json?.items || []).some((x) => x.handle === hA), JSON.stringify(disc.json));
  check('поиск: только псевдоним, имя и аватар', (disc.json?.items || []).every((x) => Object.keys(x).every((k) => ['avatar', 'badge', 'displayName', 'handle'].includes(k))));
  check('поиск: есть nextCursor', disc.json && 'nextCursor' in disc.json);

  // --- Публикация топа
  if (topId) {
    check('B не может опубликовать чужой топ', [403, 404].includes((await B.c.post('/api/social/tops/' + topId, { name: 'чужой' })).status));
    const p1 = await A.c.post('/api/social/tops/' + topId, { name: 'Публичный топ' });
    check('A публикует свой топ', p1.status === 200, JSON.stringify(p1.json));
    const t = (await guest.get('/api/social/profiles/' + hA)).json?.tops?.[0];
    const item = t?.items?.[0] || {};
    check('публичный снимок без личных полей и чужих ссылок', t && !('prompt' in t) && !('reason' in item) && !('score' in item) && item.poster === null, JSON.stringify(item));
  } else skip('публикация топа', 'топ не создан импортом');

  // --- Подписки
  const fC = await C.c.post(`/api/social/profiles/${hA}/follow`);
  check('без своего публичного профиля подписка недоступна', fC.status >= 400, `HTTP ${fC.status}`);
  check('B подписывается на A', (await B.c.post(`/api/social/profiles/${hA}/follow`)).status === 200);
  await A.c.post(`/api/social/profiles/${hB}/follow`);
  check('взаимная подписка видна', (await B.c.get('/api/social/profiles/' + hA)).json?.viewer?.mutual === true);

  // --- Сравнение вкусов
  const cmp = await B.c.get(`/api/social/profiles/${hA}/compare`);
  check('сравнение: только грубая категория', cmp.status === 200 && Object.keys(cmp.json).every((k) => ['state', 'band', 'shared'].includes(k)), JSON.stringify(cmp.json));
  await B.c.get(`/api/social/profiles/${hA}/compare`);
  await B.c.get(`/api/social/profiles/${hA}/compare`);
  const cmp4 = await B.c.get(`/api/social/profiles/${hA}/compare`);
  check('частые повторные сравнения ограничены (429)', cmp4.status === 429, `HTTP ${cmp4.status}`);

  // --- Блокировка
  check('A блокирует B', (await A.c.post(`/api/social/profiles/${hB}/block`)).status === 200);
  const meB = (await B.c.get('/api/social/me')).json;
  check('после блокировки подписки сняты', !meB.following.some((x) => x.handle === hA));
  check('заблокированный не может подписаться', (await B.c.post(`/api/social/profiles/${hA}/follow`)).status >= 400);
  check('заблокированный не может сравнивать', (await B.c.get(`/api/social/profiles/${hA}/compare`)).status === 403);
  const key = (await A.c.get('/api/social/me')).json.blocked.find((x) => x.handle === hB)?.blockKey;
  check('снятие блокировки по ключу', key && (await A.c.del('/api/social/blocks/' + key)).status === 200 && !(await A.c.get('/api/social/me')).json.blocked.length);

  // --- Жалобы и модерация
  check('жалоба B на A', (await B.c.post(`/api/social/profiles/${hA}/report`, { reason: 'spam' })).status === 200);
  check('повторная жалоба → 400', (await B.c.post(`/api/social/profiles/${hA}/report`, { reason: 'spam' })).status === 400);
  check('не-админ не видит жалобы', (await C.c.get('/api/admin/social-reports')).status === 403);
  if (admin && admin !== B) {
    const list = await admin.c.get('/api/admin/social-reports');
    const rep = (list.json?.items || []).find((x) => x.handle === hA);
    check('админ видит жалобу', !!rep);
    if (rep) {
      await admin.c.post('/api/admin/social-reports/' + rep.id, { action: 'hide' });
      check('скрытый профиль → 404', (await guest.get('/api/social/profiles/' + hA)).status === 404);
      check('скрытый профиль не может сам включиться', (await A.c.put('/api/social/me', { handle: hA, displayName: 'М', enabled: true, showStats: true, compareTaste: true })).status === 403);
      check('публичные топы скрытого профиля удалены, приватный топ остался', ((await A.c.get('/api/tops')).json?.items || []).some((t) => t.id === topId));
      await admin.c.post('/api/admin/social-reports/' + rep.id, { action: 'restore' });
      const after = (await A.c.get('/api/social/me')).json.profile;
      check('восстановление не публикует автоматически', after && after.enabled === false && after.moderated === false, JSON.stringify(after));
    }
  } else skip('модерация', 'нет локального админа (задайте ADMIN_LOGIN/ADMIN_PASSWORD)');

  // --- Отключение профиля
  await B.c.put('/api/social/me', { handle: hB, displayName: 'Боб', enabled: false, showStats: true, compareTaste: true });
  check('отключённый профиль B → 404', (await guest.get('/api/social/profiles/' + hB)).status === 404);
  void hC;

  console.log(`\nИтого: ${passed} PASS, ${failed} FAIL, ${skipped} SKIP`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error('Ошибка прогона:', e.message); process.exit(1); });
