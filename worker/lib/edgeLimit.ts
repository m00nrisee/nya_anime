// Лимит запросов к API с одного устройства. Считает встроенный ограничитель Cloudflare (бесплатно, без записей в D1).
// Устройство — сессия (cookie), без входа — IP. Картинки и виджеты не считаются: на одной странице их бывает много.
import type { Env } from '../env';
import { readCookie, sha256 } from './auth';
import { HttpError } from './http';

const FREE_PATHS = /^\/api\/(avatars|banners|post-images|widget)\//;

export async function guardDeviceRate(req: Request, env: Env, url: URL) {
  if (!url.pathname.startsWith('/api/') || (req.method === 'GET' && FREE_PATHS.test(url.pathname))) return;
  const read = env.API_RATE, write = env.API_WRITE_RATE;
  if (!read && !write) return;
  const token = readCookie(req);
  const key = token ? 's:' + (await sha256('device:' + token)).slice(0, 32) : 'ip:' + (req.headers.get('cf-connecting-ip') || 'unknown');
  const limiter = req.method === 'GET' || req.method === 'HEAD' ? read : write;
  if (limiter && !(await limiter.limit({ key })).success) {
    throw new HttpError(429, req.method === 'GET' ? 'Слишком много запросов с этого устройства. Подожди минуту.' : 'Слишком много действий подряд. Подожди минуту и попробуй снова.');
  }
}
