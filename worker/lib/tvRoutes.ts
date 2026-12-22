// Вход на телевизоре по коду. ТВ просит код и показывает его (и QR со ссылкой), человек на телефоне или компьютере,
// где уже вошёл, вводит код на странице /tv-code, а ТВ раз в несколько секунд спрашивает, подтверждён ли он.
// В базе только хеши кода и секрета устройства; код живёт 10 минут и срабатывает один раз.
import type { Env } from '../env';
import type { Ctx } from '../routes';
import { HttpError, bad, body, json, now, type Router } from './http';
import { randomToken, requireUser, sha256, toUser, userById } from './auth';
import { limitAction } from './auth-limit';
import { describeAgent, openSession } from './securityRoutes';

export const TV_CODE_TTL = 600;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без I, O, 0, 1 — их легко спутать

export function newTvCode() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  const s = Array.from(b, (x) => ALPHABET[x % 32]).join('');
  return s.slice(0, 4) + '-' + s.slice(4);
}
/** Как бы ни ввели код (строчные, пробелы, без дефиса) — приводим к виду ABCD-EFGH. */
export function normTvCode(v: unknown) {
  const s = String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === 8 ? s.slice(0, 4) + '-' + s.slice(4) : null;
}
const codeHash = (code: string) => sha256('tv-code:' + code);
const deviceHash = (secret: string) => sha256('tv-device:' + secret);

export function registerTvRoutes(router: Router<Ctx>) {
  router.post('/api/tv/code', async (req, { env }) => {
    const ip = req.headers.get('cf-connecting-ip') || 'unknown';
    await limitAction(env, 'tv-code:' + ip, 30, 3600, 'Слишком много кодов подряд. Подожди немного.');
    const t = now();
    const code = newTvCode();
    const secret = randomToken(32);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM tv_codes WHERE expires_at < ?').bind(t),
      env.DB.prepare('INSERT INTO tv_codes (code_hash, device_hash, user_id, agent, created_at, expires_at) VALUES (?, ?, NULL, ?, ?, ?)')
        .bind(await codeHash(code), await deviceHash(secret), describeAgent(req.headers.get('user-agent')), t, t + TV_CODE_TTL),
    ]);
    return json({ code, secret, expiresAt: t + TV_CODE_TTL, interval: 3 });
  });

  /** ТВ спрашивает, подтвердили ли код. Подтверждён — открываем сеанс на этом устройстве, код удаляем. */
  router.post('/api/tv/poll', async (req, { env, url }) => {
    const secret = String((await body<{ secret?: string }>(req)).secret || '').slice(0, 200);
    if (!secret) throw bad('secret');
    const dh = await deviceHash(secret);
    const row = await env.DB.prepare('SELECT user_id, expires_at FROM tv_codes WHERE device_hash = ?').bind(dh).first<{ user_id: number | null; expires_at: number }>();
    if (!row || row.expires_at < now()) throw new HttpError(410, 'Код устарел. Покажу новый.');
    if (!row.user_id) return json({ pending: true });
    // Удаляем строку условно: второй одновременный опрос сеанс уже не получит
    const del = await env.DB.prepare('DELETE FROM tv_codes WHERE device_hash = ? AND user_id = ?').bind(dh, row.user_id).run();
    if (!del.meta.changes) throw new HttpError(410, 'Код устарел. Покажу новый.');
    const u = await userById(env, row.user_id);
    if (!u) throw new HttpError(410, 'Код устарел. Покажу новый.');
    const cookie = await openSession(env, req, u.id, url.protocol === 'https:', 'tv');
    return json({ user: toUser(u) }, { headers: { 'set-cookie': cookie } });
  });

  /** На сайте: вошедший человек подтверждает код со своего телевизора. */
  router.post('/api/tv/approve', async (req, { env }) => {
    const u = await requireUser(req, env);
    await limitAction(env, 'tv-approve:' + u.id, 10, 3600, 'Слишком много попыток. Попробуй через час.');
    const code = normTvCode((await body<{ code?: string }>(req)).code);
    if (!code) throw bad('Код — 8 букв и цифр, как на экране телевизора');
    const r = await env.DB.prepare('UPDATE tv_codes SET user_id = ? WHERE code_hash = ? AND user_id IS NULL AND expires_at > ?')
      .bind(u.id, await codeHash(code), now()).run();
    if (!r.meta.changes) throw bad('Код не подошёл или устарел. Посмотри код на телевизоре ещё раз.');
    return json({ ok: true });
  });
}
