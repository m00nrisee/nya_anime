// Собирает worker/data/franchises.json: порядок просмотра популярных франшиз из открытого API Yummy (api.yani.tv).
// Запуск: node scripts/build-franchises.mjs  (нужен доступ к api.yani.tv). Пересобирать раз в несколько месяцев.
import { readFileSync, writeFileSync } from 'node:fs';

const API = 'https://api.yani.tv';
const BANNED = new Set(['Эротика', 'Хентай']);
const abs = (u) => (u && u.startsWith('//') ? 'https:' + u : u || null);
const light = (u) => (u ? u.replace(/\/posters\/full\/(\d+)\.jpg$/, '/posters/big/$1.webp') : null);
const poster = (p) => (p ? light(abs(p.big || p.medium || p.small || p.fullsize)) : null);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(API + path, { headers: { accept: 'application/json', 'user-agent': 'nya-anime/1.0' } });
    if (res.ok) return (await res.json()).response;
    await sleep(1000 * (i + 1));
  }
  throw new Error('Yummy API: ' + path);
}

const seeds = new Set(JSON.parse(readFileSync('worker/data/top100.json', 'utf8')).map((t) => t.id));
for (const offset of [0, 100, 200]) {
  const page = await get(`/anime?sort=top&limit=100&offset=${offset}&exclude_genres=100`);
  for (const a of page) seeds.add(a.anime_id);
}

const done = new Set();
const out = [];
let n = 0;
for (const id of seeds) {
  if (done.has(id)) continue;
  let a;
  try { a = await get('/anime/' + id); } catch { continue; }
  n++;
  if ((a.genres || []).some((g) => BANNED.has(g.title))) continue;
  const order = (a.viewing_order || []).map((v) => ({
    id: v.anime_id, url: v.anime_url, title: v.title, year: v.year || null, kind: v.type?.shortname ?? null, poster: poster(v.poster), note: v.data?.text ?? null,
  }));
  if (!order.some((o) => o.id === a.anime_id)) order.unshift({ id: a.anime_id, url: a.anime_url, title: a.title, year: a.year || null, kind: a.type?.shortname ?? null, poster: poster(a.poster), note: null });
  for (const o of order) done.add(o.id);
  if (order.length < 2) continue;
  const head = order.find((o) => o.kind === 'ТВ') || order[0];
  const years = order.map((o) => o.year).filter(Boolean);
  out.push({
    key: head.url,
    title: head.title,
    poster: head.poster,
    from: years.length ? Math.min(...years) : null,
    to: years.length ? Math.max(...years) : null,
    genres: (a.genres || []).map((g) => g.title).slice(0, 4),
    rating: a.rating?.average ? Math.round(a.rating.average * 100) / 100 : null,
    parts: order,
  });
  await sleep(150);
}
out.sort((x, y) => (y.rating || 0) - (x.rating || 0));
writeFileSync('worker/data/franchises.json', JSON.stringify(out));
console.log(`Тайтлов запрошено: ${n}, франшиз: ${out.length}`);
