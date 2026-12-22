import { afterEach, describe, expect, it, vi } from 'vitest';
import { guardDeviceRate } from './edgeLimit';
import { checkHuman, turnstileSiteKey, TURNSTILE_VERIFY } from './turnstile';
import type { Env } from '../env';

const limiter = (allow: number) => {
  const keys: string[] = [];
  return { keys, limit: vi.fn(async ({ key }: { key: string }) => { keys.push(key); return { success: keys.filter((k) => k === key).length <= allow }; }) };
};
const req = (path: string, method = 'GET', headers: Record<string, string> = {}) => new Request('https://nyani.uk' + path, { method, headers });
const run = (env: Partial<Env>, r: Request) => guardDeviceRate(r, env as Env, new URL(r.url));

describe('лимит запросов с одного устройства', () => {
  it('без привязок ничего не ограничивает (локально и в тестах)', async () => {
    for (let i = 0; i < 5; i++) await expect(run({}, req('/api/catalog'))).resolves.toBeUndefined();
  });
  it('чтение и изменения считаются раздельно, ключ — IP без входа', async () => {
    const read = limiter(2), write = limiter(1);
    const env = { API_RATE: read, API_WRITE_RATE: write } as Partial<Env>;
    const ip = { 'cf-connecting-ip': '203.0.113.7' };
    await run(env, req('/api/a', 'GET', ip));
    await run(env, req('/api/a', 'GET', ip));
    await expect(run(env, req('/api/a', 'GET', ip))).rejects.toMatchObject({ status: 429 });
    await run(env, req('/api/b', 'POST', ip));
    await expect(run(env, req('/api/b', 'POST', ip))).rejects.toMatchObject({ status: 429 });
    expect(read.keys[0]).toBe('ip:203.0.113.7');
    // другой адрес — свой счётчик
    await expect(run(env, req('/api/a', 'GET', { 'cf-connecting-ip': '203.0.113.8' }))).resolves.toBeUndefined();
  });
  it('с входом ключ — хеш сессии, а не сам токен', async () => {
    const read = limiter(5);
    await run({ API_RATE: read } as Partial<Env>, req('/api/a', 'GET', { cookie: `nya_s=secret-session-token`, 'cf-connecting-ip': '1.1.1.1' }));
    expect(read.keys[0]).toMatch(/^s:[0-9a-f]{32}$/);
    expect(read.keys[0]).not.toContain('secret');
  });
  it('картинки и виджеты не считаются; страницы сайта тоже', async () => {
    const read = limiter(0);
    const env = { API_RATE: read } as Partial<Env>;
    for (const p of ['/api/avatars/x', '/api/banners/x', '/api/post-images/x', '/api/widget/x', '/catalog']) await run(env, req(p));
    expect(read.limit).not.toHaveBeenCalled();
  });
});

describe('проверка на бота (Turnstile)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const on = { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET: 'sec' } as Env;
  it('без обоих ключей выключена', async () => {
    expect(turnstileSiteKey({ TURNSTILE_SITE_KEY: 'site' } as Env)).toBeNull();
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    await checkHuman({ TURNSTILE_SITE_KEY: 'site' } as Env, req('/api/auth/register', 'POST'), undefined);
    expect(f).not.toHaveBeenCalled();
  });
  it('с ключами: нет ответа — 400, неверный — 400, верный — пропускает', async () => {
    expect(turnstileSiteKey(on)).toBe('site');
    await expect(checkHuman(on, req('/x', 'POST'), '')).rejects.toMatchObject({ status: 400 });
    let success = false;
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      const b = init.body as FormData;
      expect(b.get('secret')).toBe('sec');
      expect(b.get('remoteip')).toBe('9.9.9.9');
      return Response.json({ success });
    });
    vi.stubGlobal('fetch', f);
    const r = () => req('/x', 'POST', { 'cf-connecting-ip': '9.9.9.9' });
    await expect(checkHuman(on, r(), 'tok')).rejects.toMatchObject({ status: 400 });
    success = true;
    await expect(checkHuman(on, r(), 'tok')).resolves.toBeUndefined();
    expect(f.mock.calls[0][0]).toBe(TURNSTILE_VERIFY);
  });
  it('сервис проверки недоступен — не запирает регистрацию', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down'); }));
    await expect(checkHuman(on, req('/x', 'POST'), 'tok')).resolves.toBeUndefined();
  });
});
