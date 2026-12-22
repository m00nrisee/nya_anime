// Проверка на бота — Cloudflare Turnstile (бесплатно). Включается, только когда заданы оба ключа:
// TURNSTILE_SITE_KEY (vars, публичный) и TURNSTILE_SECRET (wrangler secret put). Без них формы работают как раньше.
import type { Env } from '../env';
import { HttpError } from './http';

export const TURNSTILE_VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export const turnstileSiteKey = (env: Env) => (env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET ? env.TURNSTILE_SITE_KEY : null);

export async function checkHuman(env: Env, req: Request, token: unknown) {
  if (!turnstileSiteKey(env)) return;
  const response = typeof token === 'string' ? token.slice(0, 2048) : '';
  if (!response) throw new HttpError(400, 'Подтверди, что ты не бот: отметь галочку под формой.');
  const form = new FormData();
  form.set('secret', env.TURNSTILE_SECRET!);
  form.set('response', response);
  const ip = req.headers.get('cf-connecting-ip');
  if (ip) form.set('remoteip', ip);
  let ok: boolean;
  try {
    const r = await fetch(TURNSTILE_VERIFY, { method: 'POST', body: form });
    ok = r.ok && !!((await r.json()) as { success?: boolean }).success;
  } catch {
    // Сервис проверки недоступен: не запираем сайт, остальные лимиты продолжают работать
    console.warn('Turnstile verify unavailable');
    return;
  }
  if (!ok) throw new HttpError(400, 'Проверка на бота не пройдена. Обнови галочку под формой и попробуй ещё раз.');
}
