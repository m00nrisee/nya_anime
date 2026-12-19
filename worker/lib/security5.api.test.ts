import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import { derToRaw, describeAgent, fromB64u, toB64u } from './securityRoutes';

vi.mock('./yani', async (orig) => ({ ...(await orig<typeof import('./yani')>()), schedule: async () => [], yani: async () => [] }));
const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
let extra: Record<string, unknown> = {};
const env = () => ({ DB: D1, ...extra }) as any;
const exec = { waitUntil() {} } as any;
const ORIGIN = 'https://nya.test';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

async function call(path: string, opts: { method?: string; as?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'user-agent': UA };
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request(ORIGIN + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  const cookie = res.headers.get('set-cookie') || '';
  return { status: res.status, cookie: /nya_s=([^;]*)/.exec(cookie)?.[1] ?? null, data: (await res.json()) as any };
}
const register = async (login: string, password = "password123") => { const r = await call("/api/auth/register", { method: "POST", body: { login, password } }); if (!r.cookie) throw new Error(JSON.stringify(r)); return r.cookie; };

beforeEach(() => {
  D1 = createD1();
  extra = {};
  // Владелец уже есть — дальше обычная регистрация
  D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES ('owner', 'owner', 'x', 'x', 'admin', 0)").run();
});
afterEach(() => vi.unstubAllGlobals());

// Простейший «аутентификатор» на WebCrypto: подпись приходит в DER, как у настоящих ключей.
function rawToDer(raw: Uint8Array) {
  const int = (b: Uint8Array) => {
    let v = b;
    while (v.length > 1 && v[0] === 0 && !(v[1] & 0x80)) v = v.slice(1);
    if (v[0] & 0x80) v = Uint8Array.from([0, ...v]);
    return [0x02, v.length, ...v];
  };
  const body = [...int(raw.slice(0, 32)), ...int(raw.slice(32))];
  return Uint8Array.from([0x30, body.length, ...body]);
}
async function authData(count: number, rpId = 'nya.test') {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rpId)));
  const out = new Uint8Array(37);
  out.set(h);
  out[32] = 0x05; // UP + UV
  new DataView(out.buffer).setUint32(33, count);
  return out;
}
const clientData = (type: string, challenge: string, origin = ORIGIN) => new TextEncoder().encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }));

describe('helpers', () => {
  it('describes devices and converts signatures', () => {
    expect(describeAgent(UA)).toBe('Chrome · macOS');
    expect(describeAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1')).toBe('Safari · iOS');
    expect(describeAgent(null)).toBe('Неизвестное устройство');
    const raw = Uint8Array.from({ length: 64 }, (_, i) => (i === 0 ? 0x80 : i === 32 ? 0 : i));
    expect([...derToRaw(rawToDer(raw))]).toEqual([...raw]);
    expect([...fromB64u(toB64u(Uint8Array.from([250, 251, 252, 0, 1])))]).toEqual([250, 251, 252, 0, 1]);
  });
});

describe('sessions', () => {
  it('lists devices, logs logins and closes other sessions', async () => {
    const a = await register('alice');
    const b = (await call('/api/auth/login', { method: 'POST', body: { login: 'alice', password: 'password123' } })).cookie!;
    const list = (await call('/api/me/sessions', { as: a })).data;
    expect(list.items).toHaveLength(2);
    expect(list.items.find((s: any) => s.current).agent).toBe('Chrome · macOS');
    expect(list.items.every((s: any) => !('token' in s) && s.id.length === 20)).toBe(true);
    expect(list.logins.map((l: any) => l.method)).toEqual(['password', 'register']);
    const other = list.items.find((s: any) => !s.current);
    expect((await call('/api/me/sessions/' + list.items.find((s: any) => s.current).id, { method: 'DELETE', as: a })).status).toBe(400);
    expect((await call('/api/me/sessions/' + other.id, { method: 'DELETE', as: a })).status).toBe(200);
    expect((await call('/api/me', { as: b })).data.user).toBeNull();
    const c = (await call('/api/auth/login', { method: 'POST', body: { login: 'alice', password: 'password123' } })).cookie!;
    expect((await call('/api/me/sessions', { method: 'DELETE', as: a })).data.closed).toBe(1);
    expect((await call('/api/me', { as: c })).data.user).toBeNull();
    expect((await call('/api/me', { as: a })).data.user.login).toBe('alice');
  });
});

describe('passkeys', () => {
  it('registers a key and signs in with it; rejects replays, foreign origins and bad signatures', async () => {
    const a = await register('alice');
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const spki = new Uint8Array((await crypto.subtle.exportKey('spki', pair.publicKey)) as ArrayBuffer);
    const credId = toB64u(crypto.getRandomValues(new Uint8Array(24)));

    const opts = (await call('/api/me/passkeys/options', { method: 'POST', as: a })).data;
    expect(opts.rp.id).toBe('nya.test');
    const reg = { id: credId, name: 'MacBook', alg: -7, publicKey: toB64u(spki), authenticatorData: toB64u(await authData(0)), clientDataJSON: toB64u(clientData('webauthn.create', opts.challenge)) };
    expect((await call('/api/me/passkeys', { method: 'POST', as: a, body: { ...reg, clientDataJSON: toB64u(clientData('webauthn.create', opts.challenge, 'https://evil.test')) } })).status).toBe(400);
    const opts2 = (await call('/api/me/passkeys/options', { method: 'POST', as: a })).data;
    expect((await call('/api/me/passkeys', { method: 'POST', as: a, body: { ...reg, clientDataJSON: toB64u(clientData('webauthn.create', opts2.challenge)) } })).status).toBe(200);
    expect((await call('/api/me/passkeys', { as: a })).data.items).toMatchObject([{ id: credId, name: 'MacBook' }]);
    // Повтор того же вызова не проходит: вызов одноразовый
    expect((await call('/api/me/passkeys', { method: 'POST', as: a, body: { ...reg, clientDataJSON: toB64u(clientData('webauthn.create', opts2.challenge)) } })).status).toBe(400);

    const login = async (count: number, tamper = false) => {
      const o = (await call('/api/auth/passkey/options', { method: 'POST', body: {} })).data;
      const ad = await authData(count);
      const cd = clientData('webauthn.get', o.challenge);
      const signed = new Uint8Array([...ad, ...new Uint8Array(await crypto.subtle.digest('SHA-256', cd))]);
      if (tamper) signed[40] ^= 1;
      const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, signed));
      return call('/api/auth/passkey', { method: 'POST', body: { id: credId, authenticatorData: toB64u(ad), clientDataJSON: toB64u(cd), signature: toB64u(rawToDer(raw)) } });
    };
    const ok = await login(5);
    expect(ok.status).toBe(200);
    expect(ok.data.user.login).toBe('alice');
    expect(ok.cookie).toBeTruthy();
    expect((await login(6, true)).status).toBe(401);
    expect((await login(3)).status).toBe(401); // счётчик пошёл назад — похоже на копию ключа
    expect((await call('/api/me/sessions', { as: a })).data.logins[0].method).toBe('passkey');
    expect((await call('/api/me/passkeys/' + credId, { method: 'PUT', as: a, body: { name: 'Телефон' } })).status).toBe(200);
    expect((await call('/api/me/passkeys/' + credId, { method: 'DELETE', as: a })).status).toBe(200);
    expect((await login(9)).status).toBe(401);
  });
});

describe('password reset via Telegram', () => {
  it('sends a code, limits tries and replaces the password', async () => {
    await register('alice');
    D1.db.prepare("UPDATE users SET tg_chat_id = 4242 WHERE login = 'alice'").run();
    extra = { ...extra, TELEGRAM_BOT_TOKEN: 'test-token', TG_BASE: 'https://tg.test' };
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (_u: string, init: any) => { sent.push(JSON.parse(init.body).text); return new Response('{"ok":true}'); });

    const none = await call('/api/auth/reset/start', { method: 'POST', body: { login: 'nobody' } });
    const yes = await call('/api/auth/reset/start', { method: 'POST', body: { login: 'alice' } });
    expect(none.data).toEqual(yes.data); // одинаковый ответ — логины не перебрать
    expect(sent).toHaveLength(1);
    const code = /(\d{6})/.exec(sent[0])![1];
    const wrong = code === '000000' ? '111111' : '000000';
    expect((await call('/api/auth/reset/finish', { method: 'POST', body: { login: 'alice', code: wrong, password: 'newpassword1' } })).status).toBe(400);
    const done = await call('/api/auth/reset/finish', { method: 'POST', body: { login: 'alice', code, password: 'newpassword1' } });
    expect(done.status).toBe(200);
    expect(done.cookie).toBeTruthy();
    expect((await call('/api/auth/reset/finish', { method: 'POST', body: { login: 'alice', code, password: 'other12345' } })).status).toBe(400);
    expect((await call('/api/auth/login', { method: 'POST', body: { login: 'alice', password: 'password123' } })).status).toBe(401);
    expect((await call('/api/auth/login', { method: 'POST', body: { login: 'alice', password: 'newpassword1' } })).status).toBe(200);
  });
  it('burns the code after five wrong tries', async () => {
    await register('alice');
    D1.db.prepare("UPDATE users SET tg_chat_id = 4242 WHERE login = 'alice'").run();
    extra = { ...extra, TELEGRAM_BOT_TOKEN: 'test-token', TG_BASE: 'https://tg.test' };
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (_u: string, init: any) => { sent.push(JSON.parse(init.body).text); return new Response('{"ok":true}'); });
    await call('/api/auth/reset/start', { method: 'POST', body: { login: 'alice' } });
    const code = /(\d{6})/.exec(sent[0])![1];
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await call('/api/auth/reset/finish', { method: 'POST', body: { login: 'alice', code: wrong, password: 'newpassword1' } });
    expect((await call('/api/auth/reset/finish', { method: 'POST', body: { login: 'alice', code, password: 'newpassword1' } })).status).toBe(400);
  });
});
