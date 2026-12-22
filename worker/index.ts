import type { Env } from './env';
import { router } from './routes';
import { guardDeviceRate } from './lib/edgeLimit';
import { HttpError, json, now } from './lib/http';
import { schedule, setYaniApp, setYaniBase } from './lib/yani';
import { sendCard, tg } from './lib/telegram';
import { deliver, enqueue } from './lib/notifyQueue';
import { buildReport, fetchAnnouncements } from './lib/report';
import type { EntryRow } from './lib/entries';
import { sendReport } from './lib/notify';
import { pushNotice } from './lib/notices';
import { shikiCron } from './lib/shikimori';
import { guardPlaybackEdge } from './lib/kodikPublic';
import { staleReminders } from './lib/trackerPlus';
import { loadStopWords } from './lib/moderation';
import { cleanupTools, tracked } from './lib/tools';
import { META_PATHS, pageWithMeta, siteOrigin, sitemap } from './lib/seo';

export default {
  async fetch(req: Request, env: Env, exec: ExecutionContext): Promise<Response> {
    setYaniBase(env.YANI_BASE);
    setYaniApp(env.YANI_APP_TOKEN);
    const url = new URL(req.url);
    // www.nyani.uk → nyani.uk: один адрес, одна сессия
    if (url.hostname.startsWith('www.')) {
      url.hostname = url.hostname.slice(4);
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname === '/sitemap.xml' && req.method === 'GET') return sitemap(env, siteOrigin(url)).catch(() => new Response('', { status: 503 }));
    if (req.method === 'GET' && META_PATHS.test(url.pathname)) return pageWithMeta(req, env, url);
    if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/tg/')) return env.ASSETS.fetch(req);
    // Защита от CSRF: изменяющие запросы только со своего сайта
    if (req.method !== 'GET' && url.pathname.startsWith('/api/')) {
      const origin = req.headers.get('origin');
      if ((origin && origin !== url.origin) || req.headers.get('sec-fetch-site') === 'cross-site') return protectApi(json({ error: 'Чужой источник запроса' }, { status: 403 }));
    }
    const res = await handle(req, env, url, exec);
    // Аватарки — публичные неизменяемые картинки: оставляем их кэш, остальное API не кэшируется
    return protectApi(res, req.method === 'GET' && (url.pathname.startsWith('/api/avatars/') || url.pathname.startsWith('/api/banners/') || url.pathname.startsWith('/api/widget/')) && res.ok);
  },

  async scheduled(ev: ScheduledController, env: Env, exec: ExecutionContext) {
    setYaniBase(env.YANI_BASE);
    setYaniApp(env.YANI_APP_TOKEN);
    exec.waitUntil(env.DB.prepare('DELETE FROM auth_limits WHERE expires_at <= ?').bind(now()).run().catch(() => console.warn('Auth limit cleanup failed')));
    if (ev.cron === '0 4 * * 1') {
      exec.waitUntil(tracked(env, 'weekly', () => weeklyReports(env).then(() => staleReminders(env))).catch(() => console.warn('Weekly jobs failed')));
      exec.waitUntil(cleanupTools(env));
    } else exec.waitUntil(tracked(env, 'shikimori', () => shikiCron(env)).catch(() => console.warn('Shikimori sync failed')));
    if (ev.cron !== '0 4 * * 1') exec.waitUntil(tracked(env, 'episodes', () => checkEpisodes(env)).catch(() => console.warn('Episode check failed')).then(() => tracked(env, 'notify', () => deliver(env, now()))).catch(() => console.warn('Notification delivery failed')));
  },
} satisfies ExportedHandler<Env>;

export function protectApi(res: Response, keepCache = false): Response {
  const headers = new Headers(res.headers);
  if (!keepCache) headers.set('cache-control', 'no-store');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('referrer-policy', 'no-referrer');
  headers.set('x-frame-options', 'DENY');
  headers.set('strict-transport-security', 'max-age=31536000');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function handle(req: Request, env: Env, url: URL, exec: ExecutionContext) {
  try {
    await guardPlaybackEdge(req,env,url);
    await guardDeviceRate(req, env, url);
    if (req.method !== 'GET') await loadStopWords(env);
    const m = router.match(req.method, url.pathname);
    if (!m) return json({ error: 'Нет такого адреса' }, { status: 404 });
    return await m.h(req, { env, url, exec }, m.params);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, { status: e.status });
    console.error(e);
    return json({ error: 'Что-то сломалось на сервере. Попробуй ещё раз.' }, { status: 500 });
  }
}

/** Новые серии: сравниваем число вышедших серий с прошлой проверкой и пишем в Telegram. */
export async function checkEpisodes(env: Env) {
  const items = await schedule();
  const t = now();
  // В расписании next — следующая серия; вышедших = episode - 1
  const aired = new Map<number, { aired: number; item: (typeof items)[number] }>();
  for (const s of items) aired.set(s.id, { aired: s.episode - 1, item: s });
  const ids = [...aired.keys()];
  const prev = new Map<number, number>();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const rows = (await env.DB.prepare(`SELECT anime_id, aired FROM aired_seen WHERE anime_id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all<any>()).results;
    for (const r of rows) prev.set(r.anime_id, r.aired);
  }
  const fresh: number[] = [];
  const upd: D1PreparedStatement[] = [];
  for (const [id, { aired: n }] of aired) {
    const p = prev.get(id);
    if (p === undefined || n !== p) upd.push(env.DB.prepare('INSERT OR REPLACE INTO aired_seen (anime_id, aired, checked_at) VALUES (?, ?, ?)').bind(id, n, t));
    if (p !== undefined && n > p) fresh.push(id);
  }
  for (let i = 0; i < upd.length; i += 100) await env.DB.batch(upd.slice(i, i + 100));
  if (!fresh.length) return;
  // Уведомления на сайте о новой серии — всем, у кого тайтл в списках и включены уведомления о нём
  for (let i = 0; i < fresh.length; i += 90) {
    const chunk = fresh.slice(i, i + 90);
    const rows = (await env.DB.prepare(`SELECT e.user_id, e.anime_id, e.episode, e.title, e.url, e.poster FROM entries e
      WHERE e.anime_id IN (${chunk.map(() => '?').join(',')}) AND e.notify = 1 AND e.status IN ('watching','planned','paused')
        AND NOT EXISTS (SELECT 1 FROM dismissed d WHERE d.user_id = e.user_id AND d.anime_id = e.anime_id AND d.kind = 'calendar')`).bind(...chunk).all<any>()).results;
    for (const r of rows) {
      const ep = aired.get(r.anime_id)!.aired;
      if (ep > r.episode) await pushNotice(env, { userId: r.user_id, kind: 'episode', animeId: r.anime_id, data: { episode: ep, anime: { url: r.url, title: r.title, poster: r.poster } }, dedupe: `episode:${r.anime_id}:${ep}` }).catch(() => {});
    }
  }
  if (!env.TELEGRAM_BOT_TOKEN) return;
  for (let i = 0; i < fresh.length; i += 90) {
    const chunk = fresh.slice(i, i + 90);
    const rows = (
      await env.DB.prepare(
        `SELECT e.*, u.tg_chat_id FROM entries e JOIN users u ON u.id = e.user_id
         WHERE e.anime_id IN (${chunk.map(() => '?').join(',')}) AND e.notify = 1 AND e.status IN ('watching','planned','paused')
           AND u.tg_chat_id IS NOT NULL AND u.notify_episodes = 1
           AND NOT EXISTS (SELECT 1 FROM dismissed d WHERE d.user_id = e.user_id AND d.anime_id = e.anime_id AND d.kind = 'calendar')`,
      )
        .bind(...chunk)
        .all<EntryRow & { tg_chat_id: number; user_id: number }>()
    ).results;
    const st: D1PreparedStatement[] = [];
    const queue: { userId: number; animeId: number; episode: number }[] = [];
    for (const e of rows) {
      const a = aired.get(e.anime_id)!;
      st.push(env.DB.prepare('UPDATE entries SET episodes_aired = ? WHERE user_id = ? AND anime_id = ?').bind(a.aired, e.user_id, e.anime_id));
      // Отправка — через очередь: без дублей, с повторами и с учётом режима «сводка раз в день»
      if (a.aired > e.episode) queue.push({ userId: e.user_id, animeId: e.anime_id, episode: a.aired });
    }
    for (let j = 0; j < st.length; j += 100) await env.DB.batch(st.slice(j, j + 100));
    await enqueue(env, queue, t);
  }
}

/** Понедельник, 9:00 по Ташкенту: отчёт по анонсам для всех, в Telegram — тем, кто привязал бота. */
export async function weeklyReports(env: Env) {
  const pool = await fetchAnnouncements();
  const users = (await env.DB.prepare('SELECT id, tg_chat_id, notify_reports FROM users').all<any>()).results;
  for (const u of users) {
    const rep = await buildReport(env, u.id, pool).catch((e) => (console.error('report', u.id, e), null));
    if (!rep || !u.tg_chat_id || !u.notify_reports || !env.TELEGRAM_BOT_TOKEN) continue;
    await sendReport(env, u.tg_chat_id, u.id, rep).catch((e) => console.error('report send', u.id, e));
  }
}
