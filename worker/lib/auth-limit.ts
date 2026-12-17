import type { Env } from '../env';
import { sha256 } from './auth';
import { HttpError, now } from './http';

export async function limitAuth(req: Request, env: Env, action: 'login' | 'register') {
  const t = now();
  const window = 600;
  const expires = (Math.floor(t / window) + 1) * window;
  const ip = req.headers.get('cf-connecting-ip') || 'unknown';
  const bucket = await sha256(action + ':' + ip + ':' + expires);
  const max = action === 'login' ? 30 : 10;
  const result = await env.DB.prepare(
    'INSERT INTO auth_limits (bucket, hits, expires_at) VALUES (?, 1, ?) ' +
    'ON CONFLICT(bucket) DO UPDATE SET hits = hits + 1 WHERE hits < ?'
  ).bind(bucket, expires, max).run();
  if (!result.meta.changes) throw new HttpError(429, 'Слишком много попыток. Попробуй позже.');
}
