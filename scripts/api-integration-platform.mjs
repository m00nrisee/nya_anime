// Интеграционная проверка BACKEND-002…005 на ЛОКАЛЬНОМ сервере (история, статистика, филлеры, коллекции,
// рекомендации, уведомления). Не запускать против production: регистрирует тестовые аккаунты и пишет данные.
//
// Подготовка (локальная база с миграциями 0001–0009):
//   npm run db:migrate:local
//   в .dev.vars: TG_BASE=http://localhost:8790 (заглушка Telegram из этого скрипта) и любой непустой TELEGRAM_BOT_TOKEN
//   npx wrangler dev --port 8787 --local --local-upstream localhost:8787 --test-scheduled
// Запуск: node scripts/api-integration-platform.mjs
// Скрипт сам поднимает заглушку Telegram на :8790 и пишет служебные строки в локальную D1 через `wrangler d1 execute --local`.

import http from 'node:http';
import { execFileSync } from 'node:child_process';

const BASE = (process.env.NYA_BASE || 'http://localhost:8787').replace(/\/+$/, '');
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) { console.error('Скрипт только для локального сервера.'); process.exit(2); }
const RUN = Date.now().toString(36).slice(-5);
const NUM = Number.parseInt(RUN, 36) % 90000;
const PASSWORD = 'local-test-' + RUN + '-pass';
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? '  — ' + detail : ''}`); };

function client() {
  let cookie = '';
  const call = async (method, path, data, extra = {}) => {
    const headers = { origin: BASE, ...(cookie ? { cookie } : {}), ...(data !== undefined ? { 'content-type': 'application/json' } : {}), ...extra };
    const res = await fetch(BASE + path, { method, headers, body: data === undefined ? undefined : typeof data === 'string' ? data : JSON.stringify(data) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let json = null;
    try { json = await res.json(); } catch { /* пусто */ }
    return { status: res.status, json };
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
const sql = (command) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'nya', '--local', '--json', '--command', command], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].results;

// Вымышленные тайтлы с уникальными для прогона id
const ID = (i) => 800000 + NUM * 20 + i;
const entry = (i, extra = {}) => ({ anime_id: ID(i), status: 'completed', episode: 12, score: 7, title: `Тайтл ${i}`, url: `test-${RUN}-${i}`, genres: '["Драма"]', duration_min: 24, episodes_total: 12, ...extra });
const day = (s, h = 12) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 1000 - 18000 + h * 3600;
const exportOf = (extra) => ({ format: 'nya-anime-export', version: 1, entries: [], tops: [], dismissed: [], decisions: [], ...extra });

async function main() {
  console.log(`Сервер: ${BASE}, прогон ${RUN}\n`);
  const guest = client();
  const P = await account('pat');
  const Q = await account('quinn');

  // ================= BACKEND-002 =================
  let r = await P.c.get('/api/history');
  check('пустая история: items [] и nextCursor null', r.status === 200 && r.json.items.length === 0 && r.json.nextCursor === null, JSON.stringify(r.json));
  r = await P.c.get('/api/stats/period?from=2026-01-01&to=2026-01-31');
  check('пустая статистика: coverage none, числа null', r.json?.coverage === 'none' && r.json.episodes === null && r.json.series.length === 31 && r.json.series.every((p) => p.episodes === null), JSON.stringify(r.json).slice(0, 200));
  check('гость: /api/history → 401', (await guest.get('/api/history')).status === 401);
  check('гость: /api/stats/period → 401', (await guest.get('/api/stats/period?from=2026-01-01&to=2026-01-02')).status === 401);

  const log = [
    { anime_id: ID(0), episode: 1, minutes: 24, at: day('2026-03-01') },
    { anime_id: ID(0), episode: 2, minutes: 24, at: day('2026-03-01', 13) },
    { anime_id: ID(0), episode: 3, minutes: 24, at: day('2026-03-02') },
    { anime_id: ID(1), episode: 1, minutes: 30, at: day('2026-03-02', 14) },
    { anime_id: ID(1), episode: 2, minutes: 30, at: day('2026-03-09') },
    { anime_id: ID(1), episode: 3, minutes: 30, at: day('2026-04-01') },
    { anime_id: ID(0), episode: 2, minutes: 24, at: day('2026-04-02') }, // повторный зачёт той же серии
  ];
  r = await P.c.post('/api/me/import', exportOf({ entries: [entry(0, { status: 'watching', episode: 3 }), entry(1, { status: 'watching', episode: 3 }), entry(2, { status: 'watching', episode: 2 })], watchLog: log }));
  check('импорт истории', r.status === 200, JSON.stringify(r.json));

  const seen = [];
  let cursor = null, pages = 0;
  do {
    r = await P.c.get('/api/history?limit=3' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    seen.push(...r.json.items); cursor = r.json.nextCursor; pages++;
  } while (cursor && pages < 10);
  check('курсор: все 7 записей за 3 страницы без повторов', seen.length === 7 && pages === 3 && new Set(seen.map((x) => x.id)).size === 7, `${seen.length}/${pages}`);
  check('порядок desc по времени', seen.every((x, i) => !i || seen[i - 1].at >= x.at));
  check('в истории есть название из трекера и день', seen[0].title === 'Тайтл 0' && seen[0].day === '2026-04-02');
  r = await P.c.get('/api/history?order=asc&limit=2');
  check('order=asc', r.json.items[0].at === day('2026-03-01') && r.json.nextCursor);
  r = await P.c.get(`/api/history?animeId=${ID(1)}&from=2026-03-02&to=2026-03-31`);
  check('фильтр тайтла и дат', r.json.items.length === 2 && r.json.items.every((x) => x.animeId === ID(1)), JSON.stringify(r.json.items.map((x) => x.day)));
  for (const q of ['limit=0', 'limit=101', 'cursor=abc', 'from=2026-02-30', 'order=up', 'animeId=-1']) check(`неверный параметр ${q} → 400`, (await P.c.get('/api/history?' + q)).status === 400);
  check('чужая история не видна', (await Q.c.get('/api/history')).json.items.length === 0);
  check('чужая история не видна по animeId', (await Q.c.get(`/api/history?animeId=${ID(0)}`)).json.items.length === 0);

  r = await P.c.get('/api/stats/period?from=2026-03-01&to=2026-04-30&bucket=month');
  check('статистика: повтор серии не удвоен (6 серий)', r.json?.episodes === 6 && r.json.minutes === 24 * 3 + 30 * 3, JSON.stringify(r.json).slice(0, 300));
  check('статистика: coverage full, ряды по месяцам', r.json?.coverage === 'full' && r.json.series.map((p) => p.key).join() === '2026-03,2026-04' && r.json.series[0].episodes === 5);
  check('статистика: жанры и активные дни', r.json?.genres?.[0]?.name === 'Драма' && r.json.activeDays === 4 && r.json.titles === 2);
  r = await P.c.get('/api/stats/period?from=2026-02-20&to=2026-03-02&bucket=day');
  check('статистика: partial, дни до начала истории = null', r.json?.coverage === 'partial' && r.json.series[0].episodes === null && r.json.series.at(-1).episodes === 2 && r.json.historySince === '2026-03-01', JSON.stringify(r.json?.series?.slice(-3)));
  r = await P.c.get('/api/stats/period?from=2026-05-01&to=2026-05-07&bucket=week');
  check('статистика: реальный ноль после начала истории', r.json?.coverage === 'full' && r.json.episodes === 0 && r.json.skippedFillers === 0);
  for (const q of ['from=2026-01-01', 'from=2026-02-01&to=2026-01-01', 'from=2025-01-01&to=2026-12-31&bucket=day', 'from=2026-01-01&to=2026-01-02&bucket=year'])
    check(`stats/period ${q} → 400`, (await P.c.get('/api/stats/period?' + q)).status === 400);
  check('старый /api/stats работает', (await P.c.get('/api/stats')).status === 200);
  check('wrapped работает', (await P.c.get('/api/personal/wrapped?year=2026')).json?.episodes === 6);

  // Филлеры: гайд с известными филлерами 3, 4 и recap 6 для тайтла 2 (P на 2-й серии)
  sql(`INSERT OR REPLACE INTO guides (anime_id, data, source, updated_at) VALUES (${ID(2)}, '{"fillers":[{"ep":3,"kind":"filler"},{"ep":4,"kind":"filler"},{"ep":6,"kind":"recap"}]}', 'test', 0)`);
  r = await P.c.post(`/api/entries/${ID(2)}/skip-fillers`, { episodes: [4, 3] });
  check('пропуск филлеров 3–4: зачтены, трекер на 4-й', r.status === 200 && r.json.skipped.join() === '3,4' && r.json.episode === 4, JSON.stringify(r.json));
  r = await P.c.post(`/api/entries/${ID(2)}/skip-fillers`, { episodes: [3] });
  check('повторный пропуск не удваивает', r.status === 200 && r.json.skipped.length === 0);
  check('recap/не филлер → 400', (await P.c.post(`/api/entries/${ID(2)}/skip-fillers`, { episodes: [6] })).status === 400);
  check('не филлер (5) → 400', (await P.c.post(`/api/entries/${ID(2)}/skip-fillers`, { episodes: [5] })).status === 400);
  check('пустой список → 400', (await P.c.post(`/api/entries/${ID(2)}/skip-fillers`, { episodes: [] })).status === 400);
  check('чужой/не в трекере → 404', (await Q.c.post(`/api/entries/${ID(2)}/skip-fillers`, { episodes: [3] })).status === 404);
  check('без гайда → 400', (await P.c.post(`/api/entries/${ID(0)}/skip-fillers`, { episodes: [5] })).status === 400);
  r = await P.c.get(`/api/history?animeId=${ID(2)}`);
  check('в истории пропущенные филлеры помечены', r.json.items.length === 2 && r.json.items.every((x) => x.fillerSkipped && x.minutes === 24));
  const today = new Date(Date.now() + 18000e3).toISOString().slice(0, 10);
  r = await P.c.get(`/api/stats/period?from=${today}&to=${today}`);
  check('статистика: филлеры считаются и отдельно', r.json?.episodes === 2 && r.json.skippedFillers === 2 && r.json.minutes === 48, JSON.stringify(r.json).slice(0, 200));
  check('трекер продвинут до 4-й серии', (await P.c.get('/api/entries')).json.items.find((e) => e.animeId === ID(2))?.episode === 4);

  // ================= BACKEND-003 =================
  check('гость: коллекции → 401', (await guest.get('/api/collections')).status === 401);
  r = await P.c.post('/api/collections', { name: 'Любимое аниме', note: 'заметка' });
  const col = r.json?.collection;
  check('создание коллекции → 201', r.status === 201 && col?.name === 'Любимое аниме' && col.items.length === 0, JSON.stringify(r.json));
  check('повтор названия (другой регистр, кириллица) → 409', (await P.c.post('/api/collections', { name: '  ЛЮБИМОЕ   аниме ' })).status === 409);
  check('пустое/длинное название → 400', (await P.c.post('/api/collections', { name: ' ' })).status === 400 && (await P.c.post('/api/collections', { name: 'я'.repeat(61) })).status === 400);
  check('у другого пользователя то же название можно', (await Q.c.post('/api/collections', { name: 'Любимое аниме' })).status === 201);
  check('CSRF: чужой источник → 403', (await P.c.call('POST', '/api/collections', { name: 'x' }, { origin: 'https://evil.example' })).status === 403);
  for (const i of [0, 1, 2]) r = await P.c.post(`/api/collections/${col.id}/items`, { animeId: ID(i) });
  check('добавление трёх тайтлов', r.status === 201 && r.json.collection.items.map((x) => x.animeId).join() === [ID(0), ID(1), ID(2)].join());
  check('повтор тайтла → 409', (await P.c.post(`/api/collections/${col.id}/items`, { animeId: ID(0) })).status === 409);
  check('неверный animeId → 400', (await P.c.post(`/api/collections/${col.id}/items`, { animeId: '1' })).status === 400);
  r = await P.c.put(`/api/collections/${col.id}/order`, { animeIds: [ID(2), ID(0), ID(1)] });
  check('порядок', r.status === 200 && r.json.collection.items.map((x) => x.animeId).join() === [ID(2), ID(0), ID(1)].join());
  check('неполный порядок → 400', (await P.c.put(`/api/collections/${col.id}/order`, { animeIds: [ID(2), ID(0)] })).status === 400);
  check('порядок с повтором → 400', (await P.c.put(`/api/collections/${col.id}/order`, { animeIds: [ID(2), ID(2), ID(1)] })).status === 400);
  r = await P.c.del(`/api/collections/${col.id}/items/${ID(0)}`);
  check('удаление тайтла: позиции без дыр', r.status === 200 && r.json.collection.items.map((x) => x.position).join() === '0,1');
  check('удаление отсутствующего → 404', (await P.c.del(`/api/collections/${col.id}/items/${ID(0)}`)).status === 404);
  check('by-anime', (await P.c.get(`/api/collections/by-anime/${ID(1)}`)).json?.ids?.join() === String(col.id));
  check('чужая коллекция: GET/PUT/DELETE/add → 404', (await Q.c.get(`/api/collections/${col.id}`)).status === 404 && (await Q.c.put(`/api/collections/${col.id}`, { name: 'x' })).status === 404
    && (await Q.c.del(`/api/collections/${col.id}`)).status === 404 && (await Q.c.post(`/api/collections/${col.id}/items`, { animeId: ID(0) })).status === 404);
  check('by-anime не показывает чужие', (await Q.c.get(`/api/collections/by-anime/${ID(1)}`)).json?.ids?.length === 0);
  r = await P.c.put(`/api/collections/${col.id}`, { name: 'Пересмотреть' });
  check('переименование', r.status === 200 && r.json.collection.name === 'Пересмотреть' && r.json.collection.note === 'заметка');
  await P.c.post('/api/collections', { name: 'Вторая' });
  check('переименование в существующее → 409', (await P.c.put(`/api/collections/${col.id}`, { name: 'вторая' })).status === 409);
  r = await P.c.get('/api/collections');
  check('список: count и постеры', r.json.items.length === 2 && r.json.items.find((x) => x.id === col.id)?.count === 2);
  const exp = await P.c.get('/api/me/export');
  check('экспорт содержит коллекции и метку филлера', exp.json?.collections?.length === 2 && exp.json.watchLog.some((h) => h.filler_skipped === 1));
  r = await P.c.post('/api/me/import', exp.json);
  check('повторный импорт: без дублей коллекций и истории', r.status === 200 && (await P.c.get('/api/collections')).json.items.length === 2 && (await P.c.get('/api/history?limit=100')).json.items.length === 9, JSON.stringify(r.json));
  r = await Q.c.post('/api/me/import', exp.json);
  check('импорт копии в другой аккаунт не трогает исходный', r.status === 200 && (await Q.c.get('/api/collections')).json.items.length === 3 && (await P.c.get('/api/collections')).json.items.length === 2);
  check('удаление коллекции', (await P.c.del(`/api/collections/${col.id}`)).status === 200 && (await P.c.get(`/api/collections/${col.id}`)).status === 404);
  check('трекер не тронут удалением коллекции', (await P.c.get('/api/entries')).json.items.length === 3);
  const L = await account('lim');
  let last;
  for (let i = 0; i < 51; i++) last = await L.c.post('/api/collections', { name: 'К' + i });
  check('лимит 50 коллекций', last.status === 400 && (await L.c.get('/api/collections')).json.items.length === 50);

  // ================= BACKEND-004 =================
  // 5 согласившихся «зрителей»: все высоко оценили S (как и P) и X; X не в трекере P
  const S = ID(10), X = ID(11);
  await P.c.post('/api/me/import', exportOf({ entries: [entry(10, { score: 9 })] }));
  const peers = [];
  for (let i = 0; i < 5; i++) {
    const v = await account('peer' + i);
    await v.c.post('/api/me/import', exportOf({ entries: [entry(10, { score: 9 }), entry(11, { score: 9 })] }));
    await v.c.put('/api/social/me', { handle: `peer${i}_${RUN}`, displayName: 'Зритель', enabled: true, showStats: false, compareTaste: true });
    peers.push(v);
  }
  const hidden = await account('hidden');
  await hidden.c.post('/api/me/import', exportOf({ entries: [entry(10, { score: 9 }), entry(12, { score: 10 })] })); // без согласия
  r = await P.c.get('/api/personal/recommendations');
  const rec = r.json?.items?.find((x) => x.anime.id === X);
  check('рекомендации: агрегат 5 согласившихся', r.status === 200 && r.json.community === true && rec?.signals.includes('community') && /5\+/.test(rec.reason), `${r.status} ${JSON.stringify(r.json)?.slice(0, 300)}`);
  check('рекомендации: без логинов/хендлов/оценок других', !/peer\d_|hidden_|"score"|"login"|"handle"/.test(JSON.stringify(r.json || {})));
  check('рекомендации: нет тайтлов без согласия и из трекера', !r.json?.items?.some((x) => x.anime.id === ID(12) || x.anime.id === S || x.anime.id === ID(0)));
  await P.c.post(`/api/social/profiles/peer0_${RUN}/block`, {});
  r = await P.c.get('/api/personal/recommendations');
  check('рекомендации: блокировка → выборка 4 < 5, сигнал пропал', r.status !== 200 || !r.json.items.some((x) => x.anime.id === X), JSON.stringify(r.json)?.slice(0, 200));
  await peers[1].c.put('/api/social/me', { handle: `peer1_${RUN}`, displayName: 'Зритель', enabled: true, showStats: false, compareTaste: false });
  await P.c.del(`/api/social/profiles/peer0_${RUN}/block`);
  r = await P.c.get('/api/personal/recommendations');
  check('рекомендации: отзыв согласия учитывается', r.status !== 200 || !r.json.items.some((x) => x.anime.id === X));
  await P.c.post('/api/dismissed', { animeId: X, kind: 'top' });
  await peers[1].c.put('/api/social/me', { handle: `peer1_${RUN}`, displayName: 'Зритель', enabled: true, showStats: false, compareTaste: true });
  r = await P.c.get('/api/personal/recommendations');
  check('рекомендации: скрытый тайтл исключён', r.status !== 200 || !r.json.items.some((x) => x.anime.id === X));

  // ================= BACKEND-005 =================
  check('гость: настройки уведомлений → 401', (await guest.get('/api/me/notifications')).status === 401);
  r = await P.c.get('/api/me/notifications');
  check('настройки по умолчанию', r.json?.mode === 'instant' && r.json.dailyHour === 20 && r.json.telegramLinked === false && r.json.episodes === true, JSON.stringify(r.json));
  r = await P.c.put('/api/me/notifications', { mode: 'daily', dailyHour: 9, reports: false });
  check('смена режима', r.json?.mode === 'daily' && r.json.dailyHour === 9 && r.json.reports === false);
  check('/api/me видит notifyReports', (await P.c.get('/api/me')).json.user.notifyReports === false);
  for (const b of [{ mode: 'weekly' }, { dailyHour: 24 }, { dailyHour: 1.5 }, { episodes: 'yes' }]) check(`неверные настройки ${JSON.stringify(b)} → 400`, (await P.c.put('/api/me/notifications', b)).status === 400);
  check('PUT /api/me notifyEpisodes совместим', (await P.c.put('/api/me', { notifyEpisodes: false })).json.user.notifyEpisodes === false && (await P.c.get('/api/me/notifications')).json.episodes === false);
  await P.c.put('/api/me/notifications', { mode: 'instant', episodes: true });

  // Доставка: заглушка Telegram на :8790, никаких реальных сообщений
  const got = [];
  const tg = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const b = JSON.parse(raw || '{}');
      got.push({ method: req.url.split('/').pop(), chat: b.chat_id, text: b.text || '' });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(b.chat_id === 7000000 + NUM * 10 + 2 ? { ok: false, error_code: 403, description: 'blocked' } : { ok: true, result: { message_id: 1 } }));
    });
  }).listen(8790);
  const chatP = 7000000 + NUM * 10 + 1, chatQ = 7000000 + NUM * 10 + 2;
  const D = await account('daily');
  const chatD = 7000000 + NUM * 10 + 3;
  sql(`UPDATE users SET tg_chat_id = ${chatP} WHERE id = ${P.user.id}; UPDATE users SET tg_chat_id = ${chatQ} WHERE id = ${Q.user.id}; UPDATE users SET tg_chat_id = ${chatD}, notify_mode = 'daily', notify_hour = ${(new Date(Date.now() + 18000e3).getUTCHours() + 2) % 24} WHERE id = ${D.user.id}`);
  await Q.c.post('/api/me/import', exportOf({ entries: [entry(0, { status: 'watching', episode: 1 })] }));
  await D.c.post('/api/me/import', exportOf({ entries: [entry(0, { status: 'watching', episode: 1 })] }));
  const t0 = Math.floor(Date.now() / 1000) - 60;
  const q = (u, a, e) => `INSERT OR IGNORE INTO notify_queue (user_id, anime_id, episode, state, attempts, next_at, created_at) VALUES (${u}, ${a}, ${e}, 'pending', 0, ${t0}, ${t0})`;
  sql([q(P.user.id, ID(0), 5), q(P.user.id, ID(0), 5), q(P.user.id, ID(1), 2), q(Q.user.id, ID(0), 5), q(D.user.id, ID(0), 5)].join('; '));
  check('очередь: дубль серии не создаёт вторую строку', sql(`SELECT COUNT(*) AS n FROM notify_queue WHERE user_id = ${P.user.id} AND anime_id = ${ID(0)}`)[0].n === 1);
  const fire = () => fetch(BASE + '/cdn-cgi/handler/scheduled?cron=' + encodeURIComponent('*/30 * * * *'));
  // Cron сначала опрашивает расписание каталога, потом отправляет очередь: ждём, пока очередь не обработана
  const settle = async (done) => { for (let i = 0; i < 40 && !done(); i++) await new Promise((s) => setTimeout(s, 500)); };
  await fire();
  const state = () => Object.fromEntries(sql(`SELECT user_id || ':' || anime_id || ':' || episode AS k, state, attempts, error_code FROM notify_queue WHERE user_id IN (${P.user.id}, ${Q.user.id}, ${D.user.id})`).map((x) => [x.k, x]));
  await settle(() => state()[`${P.user.id}:${ID(0)}:5`]?.state !== 'pending');
  let st = state();
  check('instant: отправлено одно сообщение P о 5-й серии', st[`${P.user.id}:${ID(0)}:5`]?.state === 'sent' && got.filter((g) => g.chat === chatP).length === 1 && /5-я серия/.test(got.find((g) => g.chat === chatP)?.text || ''), JSON.stringify({ st, got }));
  check('уже просмотренная серия пропущена', st[`${P.user.id}:${ID(1)}:2`]?.state === 'skipped');
  check('бот заблокирован (403): failed без повторов', st[`${Q.user.id}:${ID(0)}:5`]?.state === 'failed' && st[`${Q.user.id}:${ID(0)}:5`].error_code === 403);
  check('daily вне выбранного часа: ждёт', st[`${D.user.id}:${ID(0)}:5`]?.state === 'pending' && !got.some((g) => g.chat === chatD));
  const before = got.length;
  await fire();
  await new Promise((s) => setTimeout(s, 6000));
  check('повторный запуск cron не дублирует отправку', got.length === before, `${before} → ${got.length}`);
  sql(`UPDATE users SET notify_hour = ${new Date(Date.now() + 18000e3).getUTCHours()} WHERE id = ${D.user.id}`);
  await fire();
  await settle(() => state()[`${D.user.id}:${ID(0)}:5`]?.state !== 'pending');
  st = state();
  check('daily в выбранный час: одна сводка', st[`${D.user.id}:${ID(0)}:5`]?.state === 'sent' && got.filter((g) => g.chat === chatD).length === 1 && /Новые серии за день/.test(got.find((g) => g.chat === chatD)?.text || ''));
  tg.close();

  console.log(`\nИтого: ${passed} PASS, ${failed} FAIL`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error('Ошибка прогона:', e.message); process.exit(1); });
