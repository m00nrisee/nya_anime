// Безопасность аккаунта: активные сеансы, журнал входов, ключи доступа (WebAuthn) и сброс пароля через Telegram.
import { checkHuman } from './turnstile';
import { issueToken, MAILS, mailEnabled, normEmail, sendMail } from './mail';
import type { Env } from '../env';
import type { Ctx } from '../routes';
import { HttpError, bad, body, json, now, type Router } from './http';
import { createSession, hashPassword, randomToken, readCookie, requireUser, safeEqual, sha256, toUser, userById } from './auth';
import { limitAction, limitAuth } from './auth-limit';
import { tg } from './telegram';

const CHALLENGE_TTL = 300;
const RESET_TTL = 15 * 60;
const MAX_PASSKEYS = 10;

// ---------- base64url ----------
export const toB64u = (b: ArrayBuffer | Uint8Array) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const c of u) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromB64u = (s: string) => {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s) || s.length > 8192) throw bad('Некорректные данные ключа');
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const digest = async (b: Uint8Array | string) => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof b === 'string' ? new TextEncoder().encode(b) : b));
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Короткое описание устройства по User-Agent: «Chrome · macOS». */
export function describeAgent(ua: string | null) {
  if (!ua) return 'Неизвестное устройство';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /YaBrowser/.test(ua) ? 'Яндекс Браузер' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /curl|node|undici/i.test(ua) ? 'Программа' : 'Браузер';
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} · ${os}` : browser;
}

/** Новый сеанс с отметкой устройства и записью в журнал входов. */
export async function openSession(env: Env, req: Request, userId: number, secure: boolean, method: 'password' | 'register' | 'passkey' | 'reset' | 'tv') {
  const cookie = await createSession(env, userId, secure);
  const token = cookie.slice(cookie.indexOf('=') + 1, cookie.indexOf(';'));
  const agent = describeAgent(req.headers.get('user-agent'));
  const t = now();
  await env.DB.batch([
    env.DB.prepare('UPDATE sessions SET created_at = ?, last_seen_at = ?, agent = ? WHERE token = ?').bind(t, t, agent, token),
    env.DB.prepare('INSERT INTO login_events (user_id, method, agent, at) VALUES (?, ?, ?, ?)').bind(userId, method, agent, t),
    // Журнал входов храним коротким: последние 50 записей
    env.DB.prepare('DELETE FROM login_events WHERE user_id = ? AND id NOT IN (SELECT id FROM login_events WHERE user_id = ? ORDER BY id DESC LIMIT 50)').bind(userId, userId),
  ]);
  return cookie;
}

/** Отметка активности текущего сеанса (не чаще раза в 30 минут: время нужно только списку устройств). */
export async function touchSession(req: Request, env: Env) {
  const token = readCookie(req);
  if (!token) return;
  const t = now();
  await env.DB.prepare('UPDATE sessions SET last_seen_at = ? WHERE token = ? AND (last_seen_at IS NULL OR last_seen_at < ?)').bind(t, token, t - 1800).run();
}

/** Публичный идентификатор сеанса: сам токен наружу не отдаём. */
const sessionId = async (token: string) => (await sha256('session:' + token)).slice(0, 20);

async function takeChallenge(env: Env, challenge: string, purpose: 'register' | 'login', userId: number | null) {
  const row = await env.DB.prepare('DELETE FROM auth_challenges WHERE challenge = ? AND purpose = ? RETURNING user_id, expires_at').bind(challenge, purpose).first<{ user_id: number | null; expires_at: number }>();
  if (!row || row.expires_at < now() || (userId !== null && row.user_id !== userId)) throw bad('Запрос устарел. Попробуй ещё раз.');
}

/** Проверка clientDataJSON и authenticatorData, общая для регистрации и входа. */
async function checkCeremony(env: Env, url: URL, clientData: Uint8Array, authData: Uint8Array, type: 'webauthn.create' | 'webauthn.get', userId: number | null) {
  let cd: any;
  try { cd = JSON.parse(new TextDecoder().decode(clientData)); } catch { throw bad('Некорректный ответ ключа'); }
  if (cd?.type !== type) throw bad('Некорректный ответ ключа');
  if (cd.origin !== url.origin) throw bad('Ключ создан для другого сайта');
  if (typeof cd.challenge !== 'string') throw bad('Некорректный ответ ключа');
  await takeChallenge(env, cd.challenge, type === 'webauthn.create' ? 'register' : 'login', userId);
  if (authData.length < 37) throw bad('Некорректный ответ ключа');
  if (!sameBytes(authData.slice(0, 32), await digest(url.hostname))) throw bad('Ключ создан для другого сайта');
  if (!(authData[32] & 0x01)) throw bad('Ключ не подтвердил присутствие пользователя');
  return new DataView(authData.buffer, authData.byteOffset).getUint32(33);
}

const keyParams = (alg: number) =>
  alg === -7 ? { import: { name: 'ECDSA', namedCurve: 'P-256' }, verify: { name: 'ECDSA', hash: 'SHA-256' } }
  : alg === -257 ? { import: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, verify: { name: 'RSASSA-PKCS1-v1_5' } }
  : null;

/** Подпись ECDSA от аутентификатора приходит в DER — WebCrypto ждёт r||s по 32 байта. */
export function derToRaw(der: Uint8Array) {
  if (der[0] !== 0x30) throw bad('Некорректная подпись');
  let i = 2;
  const part = () => {
    if (der[i] !== 0x02) throw bad('Некорректная подпись');
    const len = der[i + 1];
    let v = der.slice(i + 2, i + 2 + len);
    i += 2 + len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) throw bad('Некорректная подпись');
    const out = new Uint8Array(32);
    out.set(v, 32 - v.length);
    return out;
  };
  const r = part(), s = part();
  const raw = new Uint8Array(64);
  raw.set(r);
  raw.set(s, 32);
  return raw;
}

export function registerSecurityRoutes(router: Router<Ctx>) {
  // ---------- Сеансы и журнал входов ----------
  router.get('/api/me/sessions', async (req, { env }) => {
    const u = await requireUser(req, env);
    const cur = readCookie(req) || '';
    const rows = (await env.DB.prepare('SELECT token, agent, created_at, last_seen_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY COALESCE(last_seen_at, created_at, 0) DESC LIMIT 50').bind(u.id, now()).all<any>()).results;
    const items = await Promise.all(rows.map(async (r) => ({ id: await sessionId(r.token), agent: r.agent ?? 'Устройство без описания', createdAt: r.created_at ?? null, lastSeenAt: r.last_seen_at ?? null, current: r.token === cur })));
    const logins = (await env.DB.prepare('SELECT method, agent, at FROM login_events WHERE user_id = ? ORDER BY id DESC LIMIT 20').bind(u.id).all<any>()).results;
    return json({ items, logins: logins.map((l) => ({ method: l.method, agent: l.agent ?? '', at: l.at })) });
  });
  router.del('/api/me/sessions/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const cur = readCookie(req) || '';
    const rows = (await env.DB.prepare('SELECT token FROM sessions WHERE user_id = ?').bind(u.id).all<{ token: string }>()).results;
    for (const r of rows) {
      if ((await sessionId(r.token)) !== id) continue;
      if (r.token === cur) throw bad('Это текущий сеанс — для него есть кнопка «Выйти»');
      await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(r.token).run();
      return json({ ok: true });
    }
    throw new HttpError(404, 'Сеанс уже завершён');
  });
  router.del('/api/me/sessions', async (req, { env }) => {
    const u = await requireUser(req, env);
    const r = await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').bind(u.id, readCookie(req) || '').run();
    return json({ ok: true, closed: r.meta.changes ?? 0 });
  });

  // ---------- Ключи доступа: регистрация ----------
  router.get('/api/me/passkeys', async (req, { env }) => {
    const u = await requireUser(req, env);
    const rows = (await env.DB.prepare('SELECT id, name, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at').bind(u.id).all<any>()).results;
    return json({ items: rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsedAt: r.last_used_at ?? null })) });
  });
  router.post('/api/me/passkeys/options', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    await limitAction(env, 'passkey-reg:' + u.id, 20, 3600);
    const have = (await env.DB.prepare('SELECT id FROM passkeys WHERE user_id = ?').bind(u.id).all<{ id: string }>()).results;
    if (have.length >= MAX_PASSKEYS) throw bad(`Можно добавить не больше ${MAX_PASSKEYS} ключей`);
    const challenge = toB64u(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.batch([
      env.DB.prepare('DELETE FROM auth_challenges WHERE expires_at < ?').bind(now()),
      env.DB.prepare("INSERT INTO auth_challenges (challenge, user_id, purpose, expires_at) VALUES (?, ?, 'register', ?)").bind(challenge, u.id, now() + CHALLENGE_TTL),
    ]);
    return json({
      challenge,
      rp: { name: 'Nya Anime', id: url.hostname },
      user: { id: toB64u(new TextEncoder().encode('nya-user-' + u.id)), name: u.login, displayName: u.name || u.login },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      excludeCredentials: have.map((k) => ({ type: 'public-key', id: k.id })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
      attestation: 'none',
      timeout: CHALLENGE_TTL * 1000,
    });
  });
  router.post('/api/me/passkeys', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    const b = await body<{ id?: string; name?: string; clientDataJSON?: string; authenticatorData?: string; publicKey?: string; alg?: number }>(req);
    const id = String(b.id || '');
    if (!/^[A-Za-z0-9_-]{16,1400}$/.test(id)) throw bad('Некорректный ключ');
    const alg = Number(b.alg);
    const params = keyParams(alg);
    if (!params) throw bad('Этот тип ключа не поддерживается');
    const count = await checkCeremony(env, url, fromB64u(b.clientDataJSON || ''), fromB64u(b.authenticatorData || ''), 'webauthn.create', u.id);
    const spki = fromB64u(b.publicKey || '');
    try { await crypto.subtle.importKey('spki', spki, params.import, false, ['verify']); } catch { throw bad('Не удалось прочитать открытый ключ'); }
    const name = String(b.name || '').trim().slice(0, 40) || 'Ключ доступа';
    const r = await env.DB.prepare('INSERT OR IGNORE INTO passkeys (id, user_id, public_key, alg, sign_count, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, u.id, toB64u(spki), alg, count, name, now()).run();
    if (!r.meta.changes) throw bad('Этот ключ уже добавлен');
    return json({ ok: true });
  });
  router.put('/api/me/passkeys/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const name = String((await body<{ name?: string }>(req)).name || '').trim().slice(0, 40);
    if (!name) throw bad('Введи название');
    const r = await env.DB.prepare('UPDATE passkeys SET name = ? WHERE id = ? AND user_id = ?').bind(name, id, u.id).run();
    if (!r.meta.changes) throw new HttpError(404, 'Ключ не найден');
    return json({ ok: true });
  });
  router.del('/api/me/passkeys/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const r = await env.DB.prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?').bind(id, u.id).run();
    if (!r.meta.changes) throw new HttpError(404, 'Ключ не найден');
    return json({ ok: true });
  });

  // ---------- Ключи доступа: вход ----------
  router.post('/api/auth/passkey/options', async (req, { env, url }) => {
    await limitAuth(req, env, 'login', 'passkey');
    const challenge = toB64u(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.batch([
      env.DB.prepare('DELETE FROM auth_challenges WHERE expires_at < ?').bind(now()),
      env.DB.prepare("INSERT INTO auth_challenges (challenge, user_id, purpose, expires_at) VALUES (?, NULL, 'login', ?)").bind(challenge, now() + CHALLENGE_TTL),
    ]);
    return json({ challenge, rpId: url.hostname, userVerification: 'preferred', timeout: CHALLENGE_TTL * 1000 });
  });
  router.post('/api/auth/passkey', async (req, { env, url }) => {
    await limitAuth(req, env, 'login', 'passkey');
    const b = await body<{ id?: string; clientDataJSON?: string; authenticatorData?: string; signature?: string }>(req);
    const key = await env.DB.prepare('SELECT id, user_id, public_key, alg, sign_count FROM passkeys WHERE id = ?').bind(String(b.id || '')).first<any>();
    if (!key) throw new HttpError(401, 'Этот ключ не привязан ни к одному аккаунту');
    const params = keyParams(key.alg);
    if (!params) throw new HttpError(401, 'Ключ не поддерживается');
    const clientData = fromB64u(b.clientDataJSON || '');
    const authData = fromB64u(b.authenticatorData || '');
    const count = await checkCeremony(env, url, clientData, authData, 'webauthn.get', null);
    let sig = fromB64u(b.signature || '');
    if (key.alg === -7) sig = derToRaw(sig);
    const signed = new Uint8Array(authData.length + 32);
    signed.set(authData);
    signed.set(await digest(clientData), authData.length);
    const pub = await crypto.subtle.importKey('spki', fromB64u(key.public_key), params.import, false, ['verify']);
    if (!(await crypto.subtle.verify(params.verify, pub, sig, signed))) throw new HttpError(401, 'Подпись ключа не подошла');
    // Счётчик не растёт — признак копии ключа
    if (count !== 0 && key.sign_count !== 0 && count <= key.sign_count) throw new HttpError(401, 'Ключ выглядит скопированным — войди по паролю и удали его');
    await env.DB.prepare('UPDATE passkeys SET sign_count = ?, last_used_at = ? WHERE id = ?').bind(count, now(), key.id).run();
    const cookie = await openSession(env, req, key.user_id, url.protocol === 'https:', 'passkey');
    return json({ user: toUser((await userById(env, key.user_id))!) }, { headers: { 'set-cookie': cookie } });
  });

  // ---------- Сброс пароля через Telegram ----------
  const SAME_ANSWER = { ok: true, message: 'Если к аккаунту привязана почта или Telegram, мы отправили туда ссылку или код. Код из Telegram действует 15 минут, ссылка из письма — 30.' };
  router.post('/api/auth/reset/start', async (req, { env, url }) => {
    const b = await body<{ login?: string; human?: string }>(req);
    const login = String(b.login || '').trim().slice(0, 254);
    await limitAuth(req, env, 'login', 'reset:' + login);
    await checkHuman(env, req, b.human);
    if (!login) throw bad('Введи логин или почту');
    // Можно ввести логин или почту
    const u = await env.DB.prepare(`SELECT id, login, tg_chat_id, email, email_verified_at, email_pending FROM users WHERE ${login.includes('@') ? 'email = ?' : 'login = ?'}`)
      .bind(login.includes('@') ? normEmail(login) : login).first<{ id: number; login: string; tg_chat_id: number | null; email: string | null; email_verified_at: number | null; email_pending: number }>();
    // Ответ одинаковый, есть аккаунт или нет — чтобы нельзя было перебирать логины и адреса
    if (u?.email && (u.email_verified_at || u.email_pending) && mailEnabled(env)) {
      const sent = await limitAction(env, 'reset:mail:' + u.id, 3, 3600, '').then(() => true, () => false);
      if (sent) await issueToken(env, u.id, 'reset', u.email).then((raw) => sendMail(env, u.email!, MAILS.reset(url.origin + '/reset-password?token=' + raw, u.login))).catch(() => console.warn('Reset mail failed'));
    }
    if (!u || !u.tg_chat_id || !env.TELEGRAM_BOT_TOKEN) return json(SAME_ANSWER);
    await limitAction(env, 'reset:' + u.id, 3, 3600, 'Код уже отправлен. Новый можно запросить через час.');
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
    const challenge = randomToken(16);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM auth_challenges WHERE user_id = ? AND purpose = 'reset'").bind(u.id),
      env.DB.prepare("INSERT INTO auth_challenges (challenge, user_id, purpose, data, expires_at) VALUES (?, ?, 'reset', ?, ?)").bind(challenge, u.id, JSON.stringify({ hash: await sha256(challenge + ':' + code), tries: 0 }), now() + RESET_TTL),
    ]);
    await tg(env, 'sendMessage', { chat_id: u.tg_chat_id, text: `Код для сброса пароля на Nya Anime: ${code}\n\nДействует 15 минут. Если ты не просил(а) сброс — просто не вводи его нигде.` }).catch(() => null);
    return json(SAME_ANSWER);
  });
  router.post('/api/auth/reset/finish', async (req, { env, url }) => {
    const b = await body<{ login?: string; code?: string; password?: string }>(req);
    const login = String(b.login || '').trim();
    await limitAuth(req, env, 'login', 'reset:' + login);
    const password = String(b.password || '');
    if (password.length < 8 || password.length > 1024) throw bad('Пароль: от 8 до 1024 символов');
    const fail = () => new HttpError(400, 'Код не подошёл или устарел');
    const u = await env.DB.prepare('SELECT id FROM users WHERE login = ?').bind(login).first<{ id: number }>();
    if (!u) throw fail();
    const ch = await env.DB.prepare("SELECT challenge, data, expires_at FROM auth_challenges WHERE user_id = ? AND purpose = 'reset'").bind(u.id).first<any>();
    if (!ch || ch.expires_at < now()) throw fail();
    let d: { hash: string; tries: number };
    try { d = JSON.parse(ch.data); } catch { throw fail(); }
    if (d.tries >= 5) {
      await env.DB.prepare('DELETE FROM auth_challenges WHERE challenge = ?').bind(ch.challenge).run();
      throw new HttpError(400, 'Слишком много попыток. Запроси новый код.');
    }
    const code = String(b.code || '').replace(/\s/g, '');
    if (!/^\d{6}$/.test(code) || !safeEqual(await sha256(ch.challenge + ':' + code), d.hash)) {
      await env.DB.prepare('UPDATE auth_challenges SET data = ? WHERE challenge = ?').bind(JSON.stringify({ ...d, tries: d.tries + 1 }), ch.challenge).run();
      throw fail();
    }
    const n = await hashPassword(password);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?').bind(n.hash, n.salt, u.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
      env.DB.prepare("DELETE FROM auth_challenges WHERE user_id = ? AND purpose = 'reset'").bind(u.id),
    ]);
    const tgRow = await env.DB.prepare('SELECT tg_chat_id FROM users WHERE id = ?').bind(u.id).first<{ tg_chat_id: number | null }>();
    if (tgRow?.tg_chat_id) await tg(env, 'sendMessage', { chat_id: tgRow.tg_chat_id, text: 'Пароль на Nya Anime изменён, все прошлые сеансы завершены.' }).catch(() => null);
    const cookie = await openSession(env, req, u.id, url.protocol === 'https:', 'reset');
    return json({ user: toUser((await userById(env, u.id))!) }, { headers: { 'set-cookie': cookie } });
  });
}
