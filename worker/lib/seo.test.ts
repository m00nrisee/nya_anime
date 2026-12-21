import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import franchises from '../data/franchises.json';

vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  getAnime: async (id: string) => ({ id: 1, url: id, title: 'Тайтл <b>"1"</b>', kind: 'ТВ', year: 2020, genres: ['Драма'], description: 'Описание', poster: '//static.test/p.jpg' }),
}));
const { clip, metaFor, metaTags, PAGE_HEADERS, META_PATHS, siteOrigin } = await import('./seo');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const u = (p: string) => new URL('https://nyani.uk' + p);
beforeEach(() => { D1 = createD1(); });

function profile(handle: string, opts: { enabled?: number; moderated?: number } = {}) {
  const t = Math.floor(Date.now() / 1000);
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', 'user', ?)").run(handle, handle, t).lastInsertRowid);
  D1.db.prepare('INSERT INTO social_profiles (user_id, handle, display_name, bio, enabled, moderated, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, handle, handle.toUpperCase(), 'Люблю сёнэн', opts.enabled ?? 1, opts.moderated ?? 0, t);
  return id;
}

describe('превью ссылок', () => {
  it('пути с превью и адрес сайта', () => {
    expect(META_PATHS.test('/anime/x')).toBe(true);
    expect(META_PATHS.test('/u/neko/')).toBe(true);
    expect(META_PATHS.test('/anime/x/y')).toBe(false);
    expect(META_PATHS.test('/catalog')).toBe(false);
    expect(siteOrigin(new URL('http://nyani.uk/a'))).toBe('https://nyani.uk');
    expect(siteOrigin(new URL('http://localhost:8787/a'))).toBe('http://localhost:8787');
  });
  it('clip режет по словам и чистит пробелы', () => {
    expect(clip('  a\n\n b  ')).toBe('a b');
    const s = clip('слово '.repeat(100), 50);
    expect(s.length).toBeLessThanOrEqual(51);
    expect(s.endsWith('…')).toBe(true);
    expect(clip(null)).toBe('');
  });
  it('metaTags экранирует текст', () => {
    const html = metaTags({ title: '<script>"x"', description: 'a & b', image: null, type: 'website' }, 'https://nyani.uk/u/x');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;&quot;x&quot;');
    expect(html).toContain('a &amp; b');
    expect(html).toContain('og-default.png');
  });
  it('тайтл: название, описание, постер с https', async () => {
    const m = await metaFor(env(), u('/anime/hanter'));
    expect(m?.title).toBe('Тайтл <b>"1"</b>');
    expect(m?.description).toContain('ТВ · 2020 · Драма');
    expect(m?.image).toBe('https://static.test/p.jpg');
  });
  it('профиль: только включённый и не скрытый модератором', async () => {
    profile('neko');
    profile('hidden', { moderated: 1 });
    profile('off', { enabled: 0 });
    expect((await metaFor(env(), u('/u/NEKO')))?.title).toBe('NEKO (@neko)');
    expect(await metaFor(env(), u('/u/hidden'))).toBeNull();
    expect(await metaFor(env(), u('/u/off'))).toBeNull();
    expect(await metaFor(env(), u('/u/nobody'))).toBeNull();
  });
  it('новость: только видимая', async () => {
    const uid = profile('writer');
    const t = Math.floor(Date.now() / 1000);
    const vis = Number(D1.db.prepare("INSERT INTO posts (user_id, title, body, state, created_at) VALUES (?, 'Заголовок', 'Текст новости', 'visible', ?)").run(uid, t).lastInsertRowid);
    const del = Number(D1.db.prepare("INSERT INTO posts (user_id, title, body, state, created_at) VALUES (?, 'Удалено', 'x', 'deleted', ?)").run(uid, t).lastInsertRowid);
    expect((await metaFor(env(), u('/news/' + vis)))?.title).toBe('Заголовок');
    expect(await metaFor(env(), u('/news/' + del))).toBeNull();
    expect(await metaFor(env(), u('/news/abc'))).toBeNull();
  });
  it('франшиза из справочника', async () => {
    const f = (franchises as { key: string; title: string }[])[0];
    expect((await metaFor(env(), u('/franchises/' + encodeURIComponent(f.key))))?.title).toBe(`${f.title}: порядок просмотра`);
    expect(await metaFor(env(), u('/franchises/net-takoy'))).toBeNull();
  });
  it('заголовки страниц совпадают с public/_headers', () => {
    const h = readFileSync(fileURLToPath(String(new URL('../../public/_headers', import.meta.url))), 'utf8');
    for (const [k, v] of Object.entries(PAGE_HEADERS)) expect(h).toContain(`${k}: ${v}`);
  });
});
