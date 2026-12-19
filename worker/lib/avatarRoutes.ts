// Маршруты своей аватарки: загрузка, удаление и выдача картинки.
import type { Ctx } from '../routes';
import { requireUser } from './auth';
import { limitAction } from './auth-limit';
import { AVATAR_MAX_BYTES, AVATAR_PATH, BANNER_MAX_BYTES, BANNER_PATH, checkAvatar, checkBanner, fromBase64, toBase64 } from './avatar';
import { bad, HttpError, json, notFound, now, type Router } from './http';

const randomKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export function registerAvatarRoutes(router: Router<Ctx>) {
  /** Тело запроса — сама картинка (уже обрезанная и уменьшенная в браузере). */
  router.put('/api/me/avatar', async (req, { env }) => {
    const u = await requireUser(req, env);
    const declared = Number(req.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > AVATAR_MAX_BYTES) throw new HttpError(413, 'Картинка слишком большая: до 300 КБ после сжатия');
    await limitAction(env, 'avatar:' + u.id, 20, 86400, 'Аватарку можно менять до 20 раз в день');
    const bytes = new Uint8Array(await req.arrayBuffer());
    const c = checkAvatar(bytes);
    if (!c.ok) throw bad(c.error);
    const key = randomKey(), url = AVATAR_PATH + key;
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO avatars (user_id, key, mime, data, size, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT(user_id) DO UPDATE SET key = excluded.key, mime = excluded.mime, data = excluded.data, size = excluded.size, updated_at = excluded.updated_at`)
        .bind(u.id, key, c.info.mime, toBase64(bytes), bytes.length, now()),
      env.DB.prepare('UPDATE social_profiles SET avatar = ? WHERE user_id = ? AND moderated = 0').bind(url, u.id),
    ]);
    return json({ avatar: url });
  });

  router.del('/api/me/avatar', async (req, { env }) => {
    const u = await requireUser(req, env);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM avatars WHERE user_id = ?').bind(u.id),
      env.DB.prepare('UPDATE social_profiles SET avatar = NULL WHERE user_id = ?').bind(u.id),
    ]);
    return json({ avatar: null });
  });

  /** Картинка по ключу. Ключ меняется при каждой загрузке, поэтому кэш вечный. */
  router.get('/api/avatars/:key', async (_req, { env }, { key }) => {
    if (!/^[0-9a-f]{32}$/.test(key)) throw notFound('Нет такой картинки');
    const r = await env.DB.prepare('SELECT mime, data FROM avatars WHERE key = ?').bind(key).first<{ mime: string; data: string }>();
    if (!r) throw notFound('Нет такой картинки');
    return new Response(fromBase64(r.data), {
      headers: {
        'content-type': r.mime,
        'cache-control': 'public, max-age=31536000, immutable',
        'content-security-policy': "default-src 'none'; sandbox",
        'content-disposition': 'inline',
      },
    });
  });

  // ---------- Баннер профиля: те же правила, другой размер ----------
  router.put('/api/me/banner', async (req, { env }) => {
    const u = await requireUser(req, env);
    const declared = Number(req.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > BANNER_MAX_BYTES) throw new HttpError(413, 'Картинка слишком большая: до 600 КБ после сжатия');
    await limitAction(env, 'banner:' + u.id, 20, 86400, 'Баннер можно менять до 20 раз в день');
    const bytes = new Uint8Array(await req.arrayBuffer());
    const c = checkBanner(bytes);
    if (!c.ok) throw bad(c.error);
    const key = randomKey(), url = BANNER_PATH + key;
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO banners (user_id, key, mime, data, size, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT(user_id) DO UPDATE SET key = excluded.key, mime = excluded.mime, data = excluded.data, size = excluded.size, updated_at = excluded.updated_at`)
        .bind(u.id, key, c.info.mime, toBase64(bytes), bytes.length, now()),
      env.DB.prepare('UPDATE social_profiles SET banner = ? WHERE user_id = ? AND moderated = 0').bind(url, u.id),
    ]);
    return json({ banner: url });
  });
  router.del('/api/me/banner', async (req, { env }) => {
    const u = await requireUser(req, env);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM banners WHERE user_id = ?').bind(u.id),
      env.DB.prepare('UPDATE social_profiles SET banner = NULL WHERE user_id = ?').bind(u.id),
    ]);
    return json({ banner: null });
  });
  router.get('/api/banners/:key', async (_req, { env }, { key }) => {
    if (!/^[0-9a-f]{32}$/.test(key)) throw notFound('Нет такой картинки');
    const r = await env.DB.prepare('SELECT mime, data FROM banners WHERE key = ?').bind(key).first<{ mime: string; data: string }>();
    if (!r) throw notFound('Нет такой картинки');
    return new Response(fromBase64(r.data), { headers: { 'content-type': r.mime, 'cache-control': 'public, max-age=31536000, immutable', 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': 'inline' } });
  });
}
