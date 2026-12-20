import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import { parseAniList } from './importRoutes';
import { buildStopRe, resetStopWords } from './moderation';
import { scrubError, shortUa, widgetSvg } from './tools';

const NOW = Math.floor(Date.now() / 1000);
const card = (id: number) => ({ id, url: 'a-' + id, title: 'Тайтл ' + id, poster: 'https://static.yani.tv/p.webp', year: 2026, kind: 'ТВ', kindAlias: 'tv', status: null, statusAlias: 'released', rating: null, genres: [], durationMin: 24, shikimoriId: 7000 + id, malId: 7000 + id, episodes: { count: 12, aired: 12, next: null, prev: null } });
vi.mock('./yani', async (orig) => ({ ...(await orig<typeof import('./yani')>()), getAnime: async (id: string | number) => card(Number(id)), schedule: async () => [{ id: 1 }] }));
const { default: worker } = await import('../index');
const { pushStep } = await import('./shikimori');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
async function call(path: string, opts: { method?: string; as?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  const text = await res.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* svg */ }
  return { status: res.status, data, headers: res.headers };
}
function user(login: string, opts: { profile?: boolean; age?: number; role?: string; stats?: boolean } = {}) {
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', ?, ?)").run(login, login, opts.role ?? 'user', NOW - (opts.age ?? 10 * 86400)).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, NOW + 86400);
  if (opts.profile !== false) D1.db.prepare('INSERT INTO social_profiles (user_id, handle, display_name, enabled, show_stats, lists_audience, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)').run(id, login, login.toUpperCase(), opts.stats ? 1 : 0, 'all', NOW);
  return { id, tok: 'tok-' + login };
}
beforeEach(() => { D1 = createD1(); resetStopWords(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('чистые функции', () => {
  it('фильтр слов ловит начало слова, без регистра и с ё', () => {
    const re = buildStopRe(['спам', 'ёж'])!;
    expect(re.test('купи СПАМЕРСКИЙ товар'.toLowerCase())).toBe(true);
    expect(re.test('отспам')).toBe(false);
    expect(re.test('еж')).toBe(true);
    expect(buildStopRe([])).toBeNull();
  });
  it('ошибки браузера очищаются от адресов с параметрами, почты и токенов', () => {
    const s = scrubError('fail at https://nyani.uk/x?token=abc#y by me@mail.ru key ' + 'a'.repeat(40), 300);
    expect(s).toBe('fail at https://nyani.uk/x by [почта] key […]');
    expect(shortUa('Mozilla/5.0 (Linux; Android 14) AppleWebKit Chrome/120 Safari/537')).toBe('Chrome, Android');
  });
  it('виджет экранирует текст', () => {
    const svg = widgetSvg({ name: '<b>&', handle: 'x', completed: 1200, episodes: 3, hours: 1, watching: ['A"B'] });
    expect(svg).toContain('&lt;b&gt;&amp;');
    expect(svg).toContain('A&quot;B');
    expect(svg).toContain('1 200');
  });
  it('AniList: статусы, оценки и пропуск записей без MAL ID', () => {
    const items = parseAniList({ data: { MediaListCollection: { lists: [{ entries: [
      { status: 'REPEATING', progress: 3, score: 8.5, media: { idMal: 1, episodes: 12, title: { romaji: 'A' } } },
      { status: 'PLANNING', progress: 0, score: 0, media: { idMal: null, title: { romaji: 'B' } } },
      { status: 'PAUSED', progress: 2, score: 0, media: { idMal: 3, title: { english: 'C' } } },
    ] }] } } });
    expect(items).toEqual([
      { externalId: 1, title: 'A', titleRu: null, status: 'watching', episode: 3, score: 9, total: 12 },
      { externalId: 3, title: 'C', titleRu: null, status: 'paused', episode: 2, score: null, total: null },
    ]);
  });
});

describe('модерация', () => {
  it('фильтр слов: админ добавляет, комментарий не проходит, журнал без самих слов', async () => {
    const adm = user('boss', { role: 'admin' }), a = user('alice');
    expect((await call('/api/admin/stop-words', { method: 'POST', as: a.tok, body: { words: 'спам' } })).status).toBe(403);
    expect((await call('/api/admin/stop-words', { method: 'POST', as: adm.tok, body: { words: 'Спам, казино' } })).status).toBe(200);
    expect((await call('/api/admin/stop-words', { as: adm.tok })).data.items.map((w: any) => w.word)).toEqual(['казино', 'спам']);
    const bad = await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'заходи в КАЗИНО' } });
    expect(bad.status).toBe(400);
    expect((await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'обычный текст' } })).status).toBe(200);
    await call('/api/admin/stop-words', { method: 'POST', as: adm.tok, body: { words: ['казино'], remove: true } });
    expect((await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'заходи в казино' } })).status).toBe(200);
    const log = (await call('/api/admin/mod-log', { as: adm.tok })).data.items;
    expect(log[0]).toMatchObject({ action: 'stopwords:remove', admin: 'boss' });
    expect(JSON.stringify(log)).not.toContain('казино');
  });

  it('блокировка: нельзя писать, трекер работает, снятие возвращает доступ', async () => {
    const adm = user('boss', { role: 'admin' }), a = user('alice');
    expect((await call('/api/admin/bans', { method: 'POST', as: adm.tok, body: { target: '@boss', days: 3 } })).status).toBe(400);
    const r = await call('/api/admin/bans', { method: 'POST', as: adm.tok, body: { target: '@alice', days: 3, reason: 'спам' } });
    expect(r.status).toBe(200);
    expect(r.data.ban.reason).toBe('спам');
    const c = await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'привет' } });
    expect(c.status).toBe(403);
    expect(c.data.error).toContain('спам');
    expect((await call('/api/news', { method: 'POST', as: a.tok, body: { title: 'Заголовок', body: 'Текст новости тут' } })).status).toBe(403);
    expect((await call('/api/entries/5', { method: 'PUT', as: a.tok, body: { status: 'planned' } })).status).toBe(200);
    expect((await call('/api/admin/bans', { as: adm.tok })).data.items).toHaveLength(1);
    await call('/api/admin/bans', { method: 'POST', as: adm.tok, body: { target: 'alice', days: 0 } });
    expect((await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'привет' } })).status).toBe(200);
    expect((await call('/api/admin/mod-log', { as: adm.tok })).data.items.map((x: any) => x.action)).toEqual(['unban', 'ban']);
  });

  it('новый аккаунт: не больше 30 публикаций в час', async () => {
    const a = user('fresh', { age: 600 });
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'текст ' + i } })).status;
    expect(last).toBe(429);
  });
});

describe('состояние, ошибки, виджет', () => {
  it('ошибки из браузера: склеиваются, видит только админ, отметки задач в статусе', async () => {
    const adm = user('boss', { role: 'admin' });
    for (let i = 0; i < 2; i++) expect((await call('/api/errors', { method: 'POST', body: { message: 'TypeError: x is undefined', stack: 'at a (https://nyani.uk/assets/i.js?v=1:1:2)', path: '/anime/x?ep=3' } })).status).toBe(200);
    expect((await call('/api/errors', { method: 'POST', body: { message: '' } })).status).toBe(400);
    expect((await call('/api/admin/errors', { as: user('alice').tok })).status).toBe(403);
    const list = (await call('/api/admin/errors', { as: adm.tok })).data.items;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ count: 2, path: '/anime/x', stack: 'at a (https://nyani.uk/assets/i.js)' });
    D1.db.prepare('INSERT INTO status_marks (key, at, ok) VALUES (?, ?, 1)').run('episodes', NOW - 60);
    const st = (await call('/api/status')).data;
    expect(st.errors24h).toBe(2);
    expect(st.parts.find((p: any) => p.key === 'episodes').ok).toBe(true);
    expect(st.parts.find((p: any) => p.key === 'weekly').ok).toBeNull();
    expect(st.ok).toBe(true);
  });

  it('виджет: только открытый профиль с открытой статистикой', async () => {
    const a = user('alice', { stats: true });
    user('bob');
    await call('/api/entries/5', { method: 'PUT', as: a.tok, body: { status: 'watching', episode: 4 } });
    const w = await call('/api/widget/alice.svg');
    expect(w.status).toBe(200);
    expect(w.headers.get('content-type')).toContain('image/svg+xml');
    expect(w.headers.get('cache-control')).toContain('max-age=600');
    expect(w.data).toContain('Тайтл 5');
    expect((await call('/api/widget/bob.svg')).status).toBe(404);
    expect((await call('/api/widget/nobody.svg')).status).toBe(404);
  });
});

describe('Shikimori: отправка изменений', () => {
  it('очередь заполняется только при включённой отправке и уходит PATCH/POST', async () => {
    const a = user('alice');
    D1.db.prepare("INSERT INTO shiki_links (user_id, shiki_id, nickname, access_enc, refresh_enc, expires_at, push, created_at) VALUES (?, 99, 'al', 'x', 'x', ?, 0, ?)").run(a.id, NOW + 3600, NOW);
    await call('/api/entries/5', { method: 'PUT', as: a.tok, body: { status: 'watching' } });
    expect(D1.db.prepare('SELECT COUNT(*) AS n FROM shiki_push').get()).toEqual({ n: 0 });
    expect((await call('/api/shikimori', { method: 'PUT', as: a.tok, body: { push: true } })).status).toBe(200);
    await call('/api/entries/5', { method: 'PUT', as: a.tok, body: { episode: 3 } });
    await call('/api/entries/6', { method: 'PUT', as: a.tok, body: { status: 'paused' } });
    expect(D1.db.prepare('SELECT COUNT(*) AS n FROM shiki_push').get()).toEqual({ n: 2 });

    const calls: { method: string; url: string; body?: any }[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ method: init?.method ?? 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if ((init?.method ?? 'GET') === 'GET') return new Response(JSON.stringify(url.includes('target_id=7005') ? [{ id: 42, status: 'rewatching', episodes: 1, score: 0 }] : []), { status: 200 });
      return new Response('{}', { status: 200 });
    });
    const link = D1.db.prepare('SELECT * FROM shiki_links').get() as any;
    expect(await pushStep(env(), link, 'token', 10)).toBe(2);
    const writes = calls.filter((c) => c.method !== 'GET');
    expect(writes[0]).toMatchObject({ method: 'PATCH', url: 'https://shikimori.io/api/v2/user_rates/42', body: { user_rate: { status: 'rewatching', episodes: 3 } } });
    expect(writes[1]).toMatchObject({ method: 'POST', body: { user_rate: { user_id: 99, target_id: 7006, target_type: 'Anime', status: 'on_hold', episodes: 0 } } });
    expect(D1.db.prepare('SELECT COUNT(*) AS n FROM shiki_push').get()).toEqual({ n: 0 });
    // Выключение очищает очередь
    await call('/api/entries/5', { method: 'PUT', as: a.tok, body: { episode: 4 } });
    await call('/api/shikimori', { method: 'PUT', as: a.tok, body: { push: false } });
    expect(D1.db.prepare('SELECT COUNT(*) AS n FROM shiki_push').get()).toEqual({ n: 0 });
  });
});
