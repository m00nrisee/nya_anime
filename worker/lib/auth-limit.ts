import type { Env } from '../env';
import { sha256 } from './auth';
import { HttpError, now } from './http';

export async function limitAuth(req: Request, env: Env, action: 'login' | 'register', login = '') {
  const t = now();
  const window = 600;
  const expires = (Math.floor(t / window) + 1) * window;
  const ip = req.headers.get('cf-connecting-ip') || 'unknown';
  const reserve = async (scope: string, max: number) => {
    const bucket = await sha256(scope + ':' + expires);
    const result = await env.DB.prepare(
      'INSERT INTO auth_limits (bucket, hits, expires_at) VALUES (?, 1, ?) ' +
      'ON CONFLICT(bucket) DO UPDATE SET hits = hits + 1 WHERE hits < ?'
    ).bind(bucket, expires, max).run();
    if (!result.meta.changes) throw new HttpError(429, 'Слишком много попыток. Попробуй позже.');
  };
  if (action === 'register') return reserve('register:' + ip, 10);
  // Ограничиваем перебор конкретного логина и общий поток с адреса.
  const normalized = login.toLowerCase().slice(0, 32);
  await reserve('login:ip:' + ip, 120);
  await reserve('login:pair:' + JSON.stringify([ip, normalized]), 30);
}

/** Общий счётчик действий на той же таблице auth_limits (окно фиксированное, ключ хешируется). */
export async function limitAction(env: Env, scope: string, max: number, window: number, message = 'Слишком часто. Попробуй позже.') {
  const expires = (Math.floor(now() / window) + 1) * window;
  const bucket = await sha256('action:' + scope + ':' + expires);
  const result = await env.DB.prepare(
    'INSERT INTO auth_limits (bucket, hits, expires_at) VALUES (?, 1, ?) ' +
    'ON CONFLICT(bucket) DO UPDATE SET hits = hits + 1 WHERE hits < ?'
  ).bind(bucket, expires, max).run();
  if (!result.meta.changes) throw new HttpError(429, message);
}
