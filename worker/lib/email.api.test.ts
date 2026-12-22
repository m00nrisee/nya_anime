import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';

const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
let mailOn = true;
const env = () => ({ DB: D1, ...(mailOn ? { RESEND_API_KEY: 're_test' } : {}) }) as any;
const exec = { waitUntil() {} } as any;
let sent: { to: string; subject: string; text: string }[] = [];
let mailFails = false;

async function call(path: string, opts: { method?: string; cookie?: string; body?: unknown; ip?: string } = {}) {
  const headers: Record<string, string> = { 'cf-connecting-ip': opts.ip ?? '1.2.3.4' };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  const c = res.headers.get('set-cookie');
  return { status: res.status, cookie: c ? c.split(';')[0] : '', data: (await res.json()) as any };
}
const linkToken = (m: { text: string }) => /token=([A-Za-z0-9_-]+)/.exec(m.text)![1];

beforeEach(() => {
  D1 = createD1(); sent = []; mailOn = true; mailFails = false;
  // Первый пользователь уже есть — новые регистрации обычные
  D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES ('owner', 'owner', 'x', 'x', 'admin', 1)").run();
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe('https://api.resend.com/emails');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer re_test');
    if (mailFails) return new Response('{}', { status: 500 });
    const b = JSON.parse(String(init?.body));
    sent.push({ to: b.to[0], subject: b.subject, text: b.text });
    return new Response(JSON.stringify({ id: 'm1' }), { status: 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('регистрация с подтверждением почты', () => {
  it('без подтверждения войти нельзя; ссылка из письма входит один раз', async () => {
    expect((await call('/api/auth/config')).data).toEqual({ email: true, turnstile: null });
    expect((await call('/api/auth/register', { method: 'POST', body: { login: 'mira', password: 'password-1' } })).status).toBe(400);
    const r = await call('/api/auth/register', { method: 'POST', body: { login: 'mira', password: 'password-1', email: ' Mira@Example.com ' } });
    expect(r.status).toBe(200);
    expect(r.data).toEqual({ pending: true, email: 'm***a@example.com' });
    expect(r.cookie).toBe('');
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('mira@example.com');
    // В базе только хеш ссылки
    const tok = linkToken(sent[0]);
    expect(JSON.stringify(D1.db.prepare('SELECT * FROM email_tokens').all())).not.toContain(tok);

    const l = await call('/api/auth/login', { method: 'POST', body: { login: 'mira', password: 'password-1' } });
    expect(l.status).toBe(403);
    expect(l.data.code).toBe('verify');
    // Неверный пароль не выдаёт, что аккаунт ждёт подтверждения
    expect((await call('/api/auth/login', { method: 'POST', body: { login: 'mira', password: 'wrong-pass' } })).status).toBe(401);
    // Та же почта второй раз — нельзя
    expect((await call('/api/auth/register', { method: 'POST', body: { login: 'mira2', password: 'password-1', email: 'mira@example.com' } })).status).toBe(400);

    const v = await call('/api/auth/email/verify', { method: 'POST', body: { token: tok } });
    expect(v.status).toBe(200);
    expect(v.data.user).toMatchObject({ login: 'mira', email: 'mira@example.com', emailVerified: true });
    expect(v.cookie).toMatch(/^nya_s=/);
    expect((await call('/api/auth/email/verify', { method: 'POST', body: { token: tok } })).status).toBe(400);
    expect((await call('/api/auth/login', { method: 'POST', body: { login: 'mira', password: 'password-1' } })).status).toBe(200);
  });

  it('повторное письмо: одинаковый ответ, старая ссылка сгорает; письмо не ушло — аккаунта нет', async () => {
    await call('/api/auth/register', { method: 'POST', body: { login: 'mira', password: 'password-1', email: 'mira@example.com' } });
    const ghost = await call('/api/auth/email/resend', { method: 'POST', body: { login: 'nobody' } });
    const real = await call('/api/auth/email/resend', { method: 'POST', body: { login: 'mira' } });
    expect(ghost.data).toEqual(real.data);
    expect(sent).toHaveLength(2);
    expect((await call('/api/auth/email/verify', { method: 'POST', body: { token: linkToken(sent[0]) } })).status).toBe(400);
    expect((await call('/api/auth/email/verify', { method: 'POST', body: { token: linkToken(sent[1]) } })).status).toBe(200);

    mailFails = true;
    expect((await call('/api/auth/register', { method: 'POST', body: { login: 'kira', password: 'password-1', email: 'kira@example.com' } })).status).toBe(502);
    expect(D1.db.prepare("SELECT COUNT(*) AS n FROM users WHERE login = 'kira'").get()).toEqual({ n: 0 });
  });

  it('сброс пароля по ссылке: по логину или почте, старые сеансы завершаются', async () => {
    await call('/api/auth/register', { method: 'POST', body: { login: 'mira', password: 'password-1', email: 'mira@example.com' } });
    const s = await call('/api/auth/email/verify', { method: 'POST', body: { token: linkToken(sent[0]) } });
    const ghost = await call('/api/auth/reset/start', { method: 'POST', body: { login: 'ghost@example.com' } });
    const real = await call('/api/auth/reset/start', { method: 'POST', body: { login: 'MIRA@example.com' } });
    expect(ghost.data).toEqual(real.data);
    const mail = sent.at(-1)!;
    expect(mail.subject).toContain('Сброс');
    expect(mail.text).toContain('https://nya.test/reset-password?token=');
    expect((await call('/api/auth/reset/email', { method: 'POST', body: { token: linkToken(mail), password: 'short' } })).status).toBe(400);
    const r = await call('/api/auth/reset/email', { method: 'POST', body: { token: linkToken(mail), password: 'new-password-2' } });
    expect(r.status).toBe(200);
    expect((await call('/api/me', { cookie: s.cookie })).data.user).toBeNull();
    expect((await call('/api/auth/login', { method: 'POST', body: { login: 'mira', password: 'new-password-2' } })).status).toBe(200);
    expect((await call('/api/auth/reset/email', { method: 'POST', body: { token: linkToken(mail), password: 'another-pass-3' } })).status).toBe(400);
  });

  it('смена почты требует пароль и подтверждения нового адреса', async () => {
    await call('/api/auth/register', { method: 'POST', body: { login: 'mira', password: 'password-1', email: 'mira@example.com' } });
    const { cookie } = await call('/api/auth/email/verify', { method: 'POST', body: { token: linkToken(sent[0]) } });
    expect((await call('/api/me/email', { method: 'PUT', cookie, body: { email: 'new@example.com', password: 'wrong' } })).status).toBe(403);
    const r = await call('/api/me/email', { method: 'PUT', cookie, body: { email: 'new@example.com', password: 'password-1' } });
    expect(r.data).toEqual({ sent: true, email: 'n***w@example.com' });
    // До подтверждения адрес прежний
    expect((await call('/api/me', { cookie })).data.user.email).toBe('mira@example.com');
    expect((await call('/api/auth/email/verify', { method: 'POST', body: { token: linkToken(sent.at(-1)!) } })).data.kind).toBe('change');
    expect((await call('/api/me', { cookie })).data.user.email).toBe('new@example.com');
  });

  it('без ключа почты регистрация работает как раньше', async () => {
    mailOn = false;
    expect((await call('/api/auth/config')).data).toEqual({ email: false, turnstile: null });
    const r = await call('/api/auth/register', { method: 'POST', body: { login: 'mira', password: 'password-1' } });
    expect(r.status).toBe(200);
    expect(r.data.user.login).toBe('mira');
    expect(r.cookie).toMatch(/^nya_s=/);
    expect(sent).toHaveLength(0);
  });
});
