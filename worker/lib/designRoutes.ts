// Галерея оформлений пользователей, скрытый контент («Вернуть скрытое») и отзывы о рекомендациях.
import type { Ctx } from '../routes';
import { currentUser, requireUser } from './auth';
import { limitAction } from './auth-limit';
import { toAuthor } from './community';
import { HttpError, bad, body, json, notFound, now, type Router } from './http';
import { readDesign } from '../../shared/uiPrefs';

const MAX_DESIGNS = 20;
const validId = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : typeof v === 'string' && /^\d{1,10}$/.test(v) ? Number(v) : 0);
const cut = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

export function registerDesignRoutes(router: Router<Ctx>) {
  // ---------- Оформления ----------
  router.get('/api/designs', async (req, { env, url }) => {
    const u = await currentUser(req, env);
    const order = url.searchParams.get('sort') === 'new' ? 'd.created_at DESC' : 'd.installs DESC, d.created_at DESC';
    const mine = url.searchParams.get('mine') === '1';
    if (mine && !u) throw new HttpError(401, 'Нужно войти');
    const rows = (await env.DB.prepare(`SELECT d.id, d.user_id, d.name, d.data, d.installs, d.created_at, p.handle, p.display_name, p.enabled, p.moderated, a.key AS avatar
      FROM designs d LEFT JOIN social_profiles p ON p.user_id = d.user_id LEFT JOIN avatars a ON a.user_id = d.user_id
      WHERE d.state = 'visible' ${mine ? 'AND d.user_id = ?1' : ''} ORDER BY ${order} LIMIT 60`).bind(...(mine ? [u!.id] : [])).all<any>()).results;
    return json({
      items: rows.map((r) => ({
        id: r.id, name: r.name, data: readDesign(r.data), installs: r.installs, createdAt: r.created_at, mine: !!u && r.user_id === u.id,
        author: toAuthor({ handle: r.handle, display_name: r.display_name, avatar: r.avatar ? '/api/avatars/' + r.avatar : null, enabled: r.enabled, moderated: r.moderated }),
      })),
    });
  });
  router.post('/api/designs', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ name?: string; data?: unknown }>(req);
    const name = cut(b.name, 40);
    if (!name) throw bad('Придумай название');
    const data = readDesign(b.data);
    if (!data) throw bad('Нет настроек оформления');
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM designs WHERE user_id = ? AND state = 'visible'").bind(u.id).first<{ n: number }>();
    if ((n?.n ?? 0) >= MAX_DESIGNS) throw bad(`Можно опубликовать не больше ${MAX_DESIGNS} оформлений`);
    await limitAction(env, 'design:' + u.id, 10, 86400, 'На сегодня хватит публикаций');
    const r = await env.DB.prepare('INSERT INTO designs (user_id, name, data, created_at) VALUES (?, ?, ?, ?)').bind(u.id, name, JSON.stringify(data), now()).run();
    return json({ id: Number(r.meta.last_row_id) });
  });
  router.post('/api/designs/:id/install', async (req, { env }, { id }) => {
    const u = await currentUser(req, env);
    const row = await env.DB.prepare("SELECT id, user_id, data FROM designs WHERE id = ? AND state = 'visible'").bind(validId(id)).first<any>();
    if (!row) throw notFound('Оформление не найдено');
    // Установки считаем по одной в сутки от человека и не считаем свои
    if (u && u.id !== row.user_id) {
      const counted = await limitAction(env, `design-install:${u.id}:${row.id}`, 1, 86400).then(() => true, () => false);
      if (counted) await env.DB.prepare('UPDATE designs SET installs = installs + 1 WHERE id = ?').bind(row.id).run();
    }
    return json({ data: readDesign(row.data) });
  });
  router.del('/api/designs/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const row = await env.DB.prepare('SELECT user_id FROM designs WHERE id = ?').bind(validId(id)).first<{ user_id: number }>();
    if (!row) throw notFound('Оформление не найдено');
    if (row.user_id !== u.id && u.role !== 'admin') throw new HttpError(403, 'Можно удалить только своё');
    await env.DB.prepare('UPDATE designs SET state = ? WHERE id = ?').bind(row.user_id === u.id ? 'deleted' : 'hidden', validId(id)).run();
    return json({ ok: true });
  });

  // ---------- Рекомендации: «Не рекомендовать» и «Не похоже» ----------
  router.post('/api/rec-feedback', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ animeId?: number; otherId?: number; title?: string; poster?: string }>(req);
    const animeId = validId(b.animeId);
    if (!animeId) throw bad('Некорректный тайтл');
    const other = b.otherId === undefined || b.otherId === 0 ? 0 : validId(b.otherId);
    if (b.otherId && !other) throw bad('Некорректный тайтл');
    await limitAction(env, 'rec-fb:' + u.id, 300, 86400);
    await env.DB.prepare('INSERT OR REPLACE INTO rec_feedback (user_id, anime_id, other_id, title, poster, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(u.id, animeId, other, cut(b.title, 200), cut(b.poster, 300), now()).run();
    return json({ ok: true });
  });
  router.del('/api/rec-feedback/:animeId/:otherId', async (req, { env }, { animeId, otherId }) => {
    const u = await requireUser(req, env);
    await env.DB.prepare('DELETE FROM rec_feedback WHERE user_id = ? AND anime_id = ? AND other_id = ?').bind(u.id, validId(animeId), Number(otherId) || 0).run();
    return json({ ok: true });
  });

  // ---------- Всё скрытое в одном месте ----------
  router.get('/api/me/hidden', async (req, { env }) => {
    const u = await requireUser(req, env);
    const [d, f] = await Promise.all([
      env.DB.prepare("SELECT anime_id, kind, title, poster, created_at FROM dismissed WHERE user_id = ? AND kind IN ('calendar', 'top', 'rec') ORDER BY created_at DESC LIMIT 300").bind(u.id).all<any>(),
      env.DB.prepare('SELECT anime_id, other_id, title, poster, created_at FROM rec_feedback WHERE user_id = ? ORDER BY created_at DESC LIMIT 300').bind(u.id).all<any>(),
    ]);
    return json({
      items: [
        ...d.results.map((r) => ({ type: 'dismissed' as const, kind: r.kind as string, animeId: r.anime_id, otherId: 0, title: r.title ?? `Тайтл #${r.anime_id}`, poster: r.poster ?? null, at: r.created_at })),
        ...f.results.map((r) => ({ type: 'feedback' as const, kind: r.other_id ? 'similar' : 'rec', animeId: r.anime_id, otherId: r.other_id, title: r.title ?? `Тайтл #${r.anime_id}`, poster: r.poster ?? null, at: r.created_at })),
      ].sort((a, b) => b.at - a.at),
    });
  });
}
