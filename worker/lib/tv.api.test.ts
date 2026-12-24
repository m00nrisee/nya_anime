import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import { normTvCode, newTvCode } from './tvRoutes';

// Сейчас ТВ-версия закрыта; здесь проверяем, что сам вход по коду исправен
vi.mock('../../shared/features', () => ({ TV_ENABLED: true }));

const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;

async function call(path: string, opts: { method?: string; cookie?: string; body?: unknown; ip?: string } = {}) {
  const headers: Record<string, string> = { 'cf-connecting-ip': opts.ip ?? '1.2.3.4', 'user-agent': 'Mozilla/5.0 (Linux; Android 11; BRAVIA 4K) AppleWebKit Chrome/120' };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  const c = res.headers.get('set-cookie');
  return { status: res.status, cookie: c ? c.split(';')[0] : '', data: (await res.json()) as any };
}

beforeEach(() => {
  D1 = createD1();
  D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES ('owner', 'owner', 'x', 'x', 'admin', 1)").run();
});

describe('вход на телевизоре по коду', () => {
  it('код вида ABCD-EFGH без похожих символов; ввод нормализуется', () => {
    for (let i = 0; i < 50; i++) expect(newTvCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(normTvCode(' abcd efgh ')).toBe('ABCD-EFGH');
    expect(normTvCode('abc')).toBeNull();
  });

  it('ТВ ждёт → человек подтверждает на сайте → ТВ получает сеанс один раз', async () => {
    const reg = await call('/api/auth/register', { method: 'POST', body: { login: 'mira', password: 'password-1' } });
    expect(reg.status).toBe(200);
    const c = await call('/api/tv/code', { method: 'POST', body: {} });
    expect(c.status).toBe(200);
    expect(c.data.code).toMatch(/^.{4}-.{4}$/);
    // В базе нет ни кода, ни секрета в открытом виде
    const dump = JSON.stringify(D1.db.prepare('SELECT * FROM tv_codes').all());
    expect(dump).not.toContain(c.data.code);
    expect(dump).not.toContain(c.data.secret);

    expect((await call('/api/tv/poll', { method: 'POST', body: { secret: c.data.secret } })).data).toEqual({ pending: true });
    // Без входа подтвердить нельзя; неверный код — 400
    expect((await call('/api/tv/approve', { method: 'POST', body: { code: c.data.code } })).status).toBe(401);
    expect((await call('/api/tv/approve', { method: 'POST', cookie: reg.cookie, body: { code: 'ZZZZ-ZZZZ' } })).status).toBe(400);
    const ok = await call('/api/tv/approve', { method: 'POST', cookie: reg.cookie, body: { code: c.data.code.toLowerCase().replace('-', ' ') } });
    expect(ok.status).toBe(200);
    // Второй раз тот же код не подтверждается (уже занят)
    expect((await call('/api/tv/approve', { method: 'POST', cookie: reg.cookie, body: { code: c.data.code } })).status).toBe(400);

    const p = await call('/api/tv/poll', { method: 'POST', body: { secret: c.data.secret } });
    expect(p.status).toBe(200);
    expect(p.data.user).toMatchObject({ login: 'mira' });
    expect(p.cookie).toMatch(/^nya_s=/);
    expect((await call('/api/me', { cookie: p.cookie })).data.user?.login).toBe('mira');
    // Код одноразовый
    expect((await call('/api/tv/poll', { method: 'POST', body: { secret: c.data.secret } })).status).toBe(410);
    // Вход записан в журнал как «код на телевизоре»
    expect(D1.db.prepare("SELECT method FROM login_events ORDER BY id DESC LIMIT 1").get()).toEqual({ method: 'tv' });
  });

  it('устаревший код не подтверждается и не опрашивается', async () => {
    const reg = await call('/api/auth/register', { method: 'POST', body: { login: 'mira', password: 'password-1' } });
    const c = await call('/api/tv/code', { method: 'POST', body: {} });
    D1.db.prepare('UPDATE tv_codes SET expires_at = 1').run();
    expect((await call('/api/tv/approve', { method: 'POST', cookie: reg.cookie, body: { code: c.data.code } })).status).toBe(400);
    expect((await call('/api/tv/poll', { method: 'POST', body: { secret: c.data.secret } })).status).toBe(410);
    expect((await call('/api/tv/poll', { method: 'POST', body: { secret: 'nope' } })).status).toBe(410);
  });

  it('подбор кода ограничен: не больше 10 попыток в час на аккаунт', async () => {
    const reg = await call('/api/auth/register', { method: 'POST', body: { login: 'mira', password: 'password-1' } });
    for (let i = 0; i < 10; i++) expect((await call('/api/tv/approve', { method: 'POST', cookie: reg.cookie, body: { code: 'AAAA-AAA' + 'BCDEFGHJKL'[i] } })).status).toBe(400);
    expect((await call('/api/tv/approve', { method: 'POST', cookie: reg.cookie, body: { code: 'AAAA-AAAM' } })).status).toBe(429);
  });
});

describe('поиск по каталогу', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('Yummy отклонил короткий запрос (400) — пустой список, а не ошибка сервера', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"error":"bad"}', { status: 400 }));
    const r = await call('/api/anime/search?q=' + encodeURIComponent('аи'));
    expect(r.status).toBe(200);
    expect(r.data).toEqual({ items: [] });
  });
});
