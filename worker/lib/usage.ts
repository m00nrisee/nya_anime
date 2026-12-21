// Сводка ресурсов для админа: что занимает место в базе и что пишет больше всего.
// Только чтение; никаких записей, чтобы сама сводка не тратила лимит.
import type { Ctx } from '../routes';
import type { UsageMedia, UsageReport, UsageWrites } from '../../shared/usage';
import { FREE_LIMITS } from '../../shared/usage';
import { requireUser } from './auth';
import { HttpError, json, now, type Router } from './http';

const MEDIA: [key: string, label: string, sql: string][] = [
  ['avatarsGif', 'GIF-аватарки', "SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)), 0) AS b FROM avatars WHERE mime = 'image/gif'"],
  ['avatars', 'Аватарки (фото)', "SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)), 0) AS b FROM avatars WHERE mime <> 'image/gif'"],
  ['bannersGif', 'GIF-баннеры', "SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)), 0) AS b FROM banners WHERE mime = 'image/gif'"],
  ['banners', 'Баннеры (фото)', "SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)), 0) AS b FROM banners WHERE mime <> 'image/gif'"],
  ['postImages', 'Картинки в публикациях', 'SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)), 0) AS b FROM post_images'],
  ['designs', 'Оформления профиля', 'SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)), 0) AS b FROM designs'],
  ['tierlists', 'Тир-листы', 'SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)), 0) AS b FROM tierlists'],
];

/** Источники записей за сутки. ?1 — начало окна в секундах. */
const WRITES: [key: string, label: string, sql: string][] = [
  ['limits', 'Счётчики лимитов на действия', 'SELECT COALESCE(SUM(hits), 0) AS n FROM auth_limits WHERE expires_at >= ?1'],
  ['watch', 'Отметки серий', 'SELECT COUNT(*) AS n FROM watch_log WHERE at >= ?1'],
  ['journal', 'Изменения трекера (журнал)', 'SELECT COUNT(*) AS n FROM entry_log WHERE at >= ?1'],
  ['player', 'Время в плеере (строк обновлено)', 'SELECT COUNT(*) AS n FROM kodik_watch_time WHERE updated_at >= ?1 * 1000'],
  ['notifications', 'Уведомления', 'SELECT COUNT(*) AS n FROM notifications WHERE created_at >= ?1'],
  ['comments', 'Комментарии', 'SELECT COUNT(*) AS n FROM comments WHERE created_at >= ?1'],
  ['posts', 'Публикации', 'SELECT COUNT(*) AS n FROM posts WHERE created_at >= ?1'],
  ['dm', 'Личные сообщения', 'SELECT COUNT(*) AS n FROM dm_messages WHERE created_at >= ?1'],
  ['chats', 'Чаты, комнаты, клубы', 'SELECT (SELECT COUNT(*) FROM chat_messages WHERE created_at >= ?1) + (SELECT COUNT(*) FROM watch_room_messages WHERE created_at >= ?1) + (SELECT COUNT(*) FROM club_posts WHERE created_at >= ?1) AS n'],
  ['logins', 'Входы в аккаунт', 'SELECT COUNT(*) AS n FROM login_events WHERE at >= ?1'],
];

export function registerUsageRoutes(router: Router<Ctx>) {
  router.get('/api/admin/usage', async (req, { env }) => {
    const u = await requireUser(req, env);
    if (u.role !== 'admin') throw new HttpError(403, 'Только для админа');
    const t = now(), since = t - 86400;
    const [media, writes, users, size] = await Promise.all([
      Promise.all(MEDIA.map(async ([key, label, sql]): Promise<UsageMedia> => {
        const r = await env.DB.prepare(sql).first<{ n: number; b: number }>().catch(() => null);
        return { key, label, count: r?.n ?? 0, bytes: r?.b ?? 0 };
      })),
      Promise.all(WRITES.map(async ([key, label, sql]): Promise<UsageWrites> => {
        const r = await env.DB.prepare(sql).bind(since).first<{ n: number }>().catch(() => null);
        return { key, label, rows: r?.n ?? 0 };
      })),
      env.DB.prepare('SELECT (SELECT COUNT(*) FROM users) AS total, (SELECT COUNT(*) FROM users WHERE last_seen_at >= ?1) AS active, (SELECT COUNT(*) FROM entries) AS entries').bind(since).first<{ total: number; active: number; entries: number }>(),
      // D1 сообщает размер базы в meta любого запроса
      env.DB.prepare('SELECT 1').all(),
    ]);
    const bytes = Number((size.meta as any)?.size_after);
    const report: UsageReport = {
      dbBytes: Number.isFinite(bytes) && bytes > 0 ? bytes : null,
      media,
      writes: writes.sort((a, b) => b.rows - a.rows),
      users: { total: users?.total ?? 0, active24h: users?.active ?? 0, entries: users?.entries ?? 0 },
      free: FREE_LIMITS,
      at: t,
    };
    return json(report);
  });
}
