import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import { checkAvatar, checkBanner, imageInfo } from './avatar';
import { isTimeZone, offsetLabel, tzOffset } from '../../shared/timezone';
import { readListPrefs, validListPrefs } from '../../shared/community';
import { listsVisible } from './community';
import { dayOf, parseDay } from './history';

vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  getAnime: async (id: string | number) => ({ id: Number(id), url: 'anime-' + id, title: 'Тайтл ' + id }),
}));
const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
const DAY = 86400;

async function call(path: string, opts: { method?: string; as?: string; body?: unknown; raw?: Uint8Array } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const body = opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined);
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body }), env(), exec);
  const type = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, data: type.includes('json') ? ((await res.json()) as any) : new Uint8Array(await res.arrayBuffer()) };
}
function user(login: string) {
  const t = Math.floor(Date.now() / 1000);
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', 'user', ?)").run(login, login, t - 30 * DAY).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, t + DAY);
  return 'tok-' + login;
}
const profile = (as: string, handle: string, extra: Record<string, unknown> = {}) =>
  call('/api/social/me', { method: 'PUT', as, body: { handle, displayName: handle.toUpperCase(), enabled: true, showStats: false, compareTaste: false, ...extra } });

/** Минимальный заголовок PNG нужного размера (данные картинки серверу не нужны). */
function png(w: number, h: number) {
  const b = new Uint8Array(40);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
function webpX(w: number, h: number) {
  const b = new Uint8Array(40);
  b.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  b.set([...'WEBPVP8X'].map((c) => c.charCodeAt(0)), 8);
  b[24] = (w - 1) & 255; b[25] = ((w - 1) >> 8) & 255; b[27] = (h - 1) & 255; b[28] = ((h - 1) >> 8) & 255;
  return b;
}
function jpeg(w: number, h: number) {
  // SOI, APP0 (длина 16), SOF0 с высотой и шириной
  const b = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...new Array(14).fill(0), 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, ...new Array(12).fill(0)]);
  return b;
}

beforeEach(() => { D1 = createD1(); });

describe('avatar files', () => {
  it('reads type and size from the header', () => {
    expect(imageInfo(png(512, 512))).toEqual({ mime: 'image/png', width: 512, height: 512 });
    expect(imageInfo(webpX(400, 300))).toEqual({ mime: 'image/webp', width: 400, height: 300 });
    expect(imageInfo(jpeg(320, 240))).toEqual({ mime: 'image/jpeg', width: 320, height: 240 });
    expect(imageInfo(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>              '))).toBeNull();
  });
  it('rejects empty, huge, oversized and foreign files', () => {
    expect(checkAvatar(new Uint8Array())).toMatchObject({ ok: false });
    expect(checkAvatar(png(4000, 4000))).toEqual({ ok: false, error: 'Слишком большое разрешение: до 1024×1024' });
    expect(checkBanner(png(2000, 700))).toMatchObject({ ok: true });
    expect(checkBanner(png(2000, 1400))).toMatchObject({ ok: false });
    const big = png(100, 100), padded = new Uint8Array(301 * 1024); padded.set(big);
    expect(checkAvatar(padded)).toMatchObject({ ok: false });
    expect(checkAvatar(png(256, 256))).toMatchObject({ ok: true });
  });
  it('accepts animated GIF for avatars and banners with its own limit, not for post images', async () => {
    const { checkImage, GIF_MAX_BYTES } = await import('./avatar');
    const gif = (w: number, h: number, size = 40) => { const b = new Uint8Array(size); b.set([...new TextEncoder().encode('GIF89a'), w & 255, w >> 8, h & 255, h >> 8]); return b; };
    expect(imageInfo(gif(320, 320))).toEqual({ mime: 'image/gif', width: 320, height: 320 });
    expect(checkAvatar(gif(320, 320, 900 * 1024))).toMatchObject({ ok: true, info: { mime: 'image/gif' } });
    expect(checkBanner(gif(960, 320, 900 * 1024))).toMatchObject({ ok: true });
    expect(checkAvatar(gif(320, 320, GIF_MAX_BYTES + 1))).toMatchObject({ ok: false });
    expect(checkAvatar(gif(4000, 4000))).toMatchObject({ ok: false });
    const bigPng = new Uint8Array(400 * 1024); bigPng.set(png(100, 100));
    expect(checkAvatar(bigPng)).toMatchObject({ ok: false }); // для PNG лимит прежний
    expect(checkImage(gif(320, 320), 300 * 1024, 2000, 2000)).toMatchObject({ ok: false }); // без явного разрешения GIF не принимается
  });
});

describe('time zones', () => {
  it('validates names and computes offsets', () => {
    expect(isTimeZone('Asia/Tashkent')).toBe(true);
    expect(isTimeZone('Mars/Olympus')).toBe(false);
    expect(isTimeZone('../../etc')).toBe(false);
    expect(tzOffset('Asia/Tashkent')).toBe(5 * 3600);
    expect(tzOffset('Europe/Moscow')).toBe(3 * 3600);
    expect(tzOffset('bad zone')).toBe(5 * 3600);
    expect(offsetLabel(-3 * 3600 - 1800)).toBe('UTC−3:30');
  });
  it('shifts calendar days by the user offset', () => {
    const at = Date.UTC(2026, 11, 18, 20, 30) / 1000; // 20:30 UTC
    expect(dayOf(at)).toBe('2026-12-19'); // Ташкент, UTC+5
    expect(dayOf(at, 3 * 3600)).toBe('2026-12-18'); // Москва
    expect(parseDay('2026-12-18', 3 * 3600)).toBe(Date.UTC(2026, 11, 18) / 1000 - 3 * 3600);
  });
  it('saves only valid zones for the user', async () => {
    const a = user('alice');
    expect((await call('/api/me', { method: 'PUT', as: a, body: { tz: 'Nowhere/City' } })).status).toBe(400);
    const r = await call('/api/me', { method: 'PUT', as: a, body: { tz: 'Europe/Moscow' } });
    expect(r.data.user.tz).toBe('Europe/Moscow');
  });
});

describe('list display settings', () => {
  it('parses strictly on input and leniently from storage', () => {
    expect(validListPrefs({ hidden: ['dropped'], sort: 'title', view: 'list', favorites: false })).toEqual({ hidden: ['dropped'], sort: 'title', view: 'list', favorites: false });
    expect(validListPrefs({ hidden: ['secret'], sort: 'title', view: 'list', favorites: false })).toBeNull();
    expect(readListPrefs('not json')).toEqual({ hidden: [], sort: 'updated', view: 'grid', favorites: true });
    expect(listsVisible('mutual', { own: false, authed: true, mutual: false })).toBe(false);
    expect(listsVisible('auth', { own: false, authed: true, mutual: false })).toBe(true);
    expect(listsVisible('none', { own: true, authed: true, mutual: false })).toBe(true);
  });
  it('applies audience and hidden statuses for visitors but not the owner', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice', { listsAudience: 'auth', listPrefs: { hidden: ['dropped'], sort: 'title', view: 'list', favorites: true } });
    await profile(b, 'bob');
    D1.db.prepare("INSERT INTO entries (user_id, anime_id, status, episode, title, url, updated_at) VALUES (1, 5, 'watching', 3, 'Б', 'anime-5', 2), (1, 6, 'watching', 1, 'А', 'anime-6', 1), (1, 7, 'dropped', 2, 'В', 'anime-7', 3)").run();
    const guest = await call('/api/social/profiles/alice');
    expect(guest.data.extra).toMatchObject({ lists: null, listsHidden: true });
    const visitor = await call('/api/social/profiles/alice', { as: b });
    expect(visitor.data.extra.lists.watching.map((x: any) => x.title)).toEqual(['А', 'Б']);
    expect(visitor.data.extra.lists.dropped).toBeUndefined();
    expect(visitor.data.extra.lists.counts.dropped).toBeUndefined();
    expect(visitor.data.extra.listPrefs).toMatchObject({ sort: 'title', view: 'list' });
    const owner = await call('/api/social/profiles/alice', { as: a });
    expect(owner.data.extra.lists.dropped).toHaveLength(1);
    expect((await profile(a, 'alice', { listPrefs: { hidden: ['nope'] } })).status).toBe(400);
  });
});

describe('avatar upload', () => {
  it('stores, serves with long cache and removes', async () => {
    const a = user('alice');
    await profile(a, 'alice');
    expect((await call('/api/me/avatar', { method: 'PUT', raw: png(64, 64) })).status).toBe(401);
    expect((await call('/api/me/avatar', { method: 'PUT', as: a, raw: new TextEncoder().encode('<html>'.padEnd(40, ' ')) })).status).toBe(400);
    const up = await call('/api/me/avatar', { method: 'PUT', as: a, raw: png(64, 64) });
    expect(up.status).toBe(200);
    expect(up.data.avatar).toMatch(/^\/api\/avatars\/[0-9a-f]{32}$/);
    const img = await call(up.data.avatar);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(img.headers.get('cache-control')).toContain('immutable');
    expect(img.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Array.from(img.data as Uint8Array)).toEqual(Array.from(png(64, 64)));
    const p = await call('/api/social/profiles/alice');
    expect(p.data.avatar ?? p.data.extra.avatar).toBe(up.data.avatar);
    expect((await call('/api/community/counts', { as: a })).data.avatar).toBe(up.data.avatar);
    // Адрес чужой картинки в настройках не принимается: аватарка не меняется
    await profile(a, 'alice', { avatar: 'https://static.yani.tv/posters/big/1.webp' });
    expect((await call('/api/social/profiles/alice')).data.extra.avatar).toBe(up.data.avatar);
    await call('/api/me/avatar', { method: 'DELETE', as: a });
    expect((await call(up.data.avatar)).status).toBe(404);
    expect((await call('/api/social/profiles/alice')).data.extra.avatar).toBeNull();
  });
  it('new profile picks up an avatar uploaded before it was created', async () => {
    const a = user('alice');
    const up = await call('/api/me/avatar', { method: 'PUT', as: a, raw: webpX(128, 128) });
    await profile(a, 'alice');
    expect((await call('/api/social/profiles/alice')).data.extra.avatar).toBe(up.data.avatar);
  });
});
