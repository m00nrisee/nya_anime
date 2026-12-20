// F-X: модерация (блокировки, фильтр слов, журнал), ошибки браузера, состояние сервиса, виджет профиля.
import type { Ctx } from '../routes';
import type { Env } from '../env';
import { requireUser, sha256, type UserRow } from './auth';
import { limitAction } from './auth-limit';
import { HttpError, bad, body, json, notFound, now, type Router } from './http';
import { publicHandle } from './social';
import { schedule } from './yani';
import { banOf, logMod, normWord, resetStopWords, STOP_LEN, STOP_MAX } from './moderation';

async function requireAdmin(req: Request, env: Env): Promise<UserRow> {
  const u = await requireUser(req, env);
  if (u.role !== 'admin') throw new HttpError(403, 'Только для админа');
  return u;
}

// ---------- Отметки фоновых задач ----------

export async function markJob(env: Env, key: string, ok: boolean, note = '') {
  await env.DB.prepare('INSERT INTO status_marks (key, at, ok, note) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET at = excluded.at, ok = excluded.ok, note = excluded.note')
    .bind(key, now(), ok ? 1 : 0, note.slice(0, 200) || null).run().catch(() => undefined);
}

/** Выполнить задачу расписания и записать отметку для страницы состояния. */
export async function tracked(env: Env, key: string, job: () => Promise<unknown>) {
  try { await job(); await markJob(env, key, true); } catch (e) { await markJob(env, key, false); throw e; }
}

/** Ошибки браузера старше двух недель и старый журнал модерации (год) удаляются. */
export async function cleanupTools(env: Env) {
  const t = now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM client_errors WHERE last_at < ?').bind(t - 14 * 86400),
    env.DB.prepare('DELETE FROM mod_log WHERE created_at < ?').bind(t - 365 * 86400),
    // Картинки публикаций, которые загрузили, но так и не опубликовали (черновик закрыт), — старше двух суток
    env.DB.prepare('DELETE FROM post_images WHERE post_id IS NULL AND created_at < ?').bind(t - 2 * 86400),
    // Картинки удалённых публикаций
    env.DB.prepare('DELETE FROM post_images WHERE post_id IS NOT NULL AND post_id NOT IN (SELECT id FROM posts)'),
  ]).catch(() => undefined);
}

// ---------- Ошибки браузера ----------

const ERR_MSG = 300, ERR_STACK = 2000;
/** Убираем из текста ошибки адреса с параметрами, почту и длинные токены — сохраняем только суть. */
export function scrubError(s: unknown, max: number) {
  if (typeof s !== 'string') return '';
  return s
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ' ')
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s)]*/g, '$1')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[почта]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[…]')
    .slice(0, max)
    .trim();
}
const cleanPath = (s: unknown) => (typeof s === 'string' && s.startsWith('/') ? s.split(/[?#]/)[0].slice(0, 200) : null);
/** Только семейство браузера и система — без полной строки User-Agent. */
export function shortUa(ua: string) {
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /YaBrowser\//.test(ua) ? 'Яндекс' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'другой';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${b}, ${os}` : b;
}

// ---------- Виджет ----------

const xml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const fmt = (n: number) => n.toLocaleString('ru-RU').replace(/\u00a0/g, ' ');

export function widgetSvg(d: { name: string; handle: string; completed: number; episodes: number; hours: number; watching: string[] }) {
  const stat = (x: number, v: number, label: string) => `<text x="${x}" y="104" class="v">${fmt(v)}</text><text x="${x}" y="122" class="l">${label}</text>`;
  const now = d.watching.length ? `<text x="24" y="150" class="l">Смотрю: <tspan class="w">${xml(cut(d.watching.join(' · '), 58))}</tspan></text>` : '';
  const h = d.watching.length ? 170 : 146;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="${h}" viewBox="0 0 480 ${h}" role="img" aria-label="${xml(d.name)} на Nya Anime">
<style>text{font-family:Onest,'Segoe UI',system-ui,-apple-system,sans-serif;fill:#f4eff8}.n{font-size:19px;font-weight:700}.h{font-size:13px;fill:#a79fb5}.v{font-size:24px;font-weight:700}.l{font-size:12px;fill:#a79fb5}.w{fill:#f4eff8}.b{font-size:12px;font-weight:700;fill:#ff5a6e}</style>
<rect width="480" height="${h}" rx="16" fill="#17141f"/><rect x=".5" y=".5" width="479" height="${h - 1}" rx="15.5" fill="none" stroke="#2c2638"/>
<rect x="24" y="22" width="4" height="34" rx="2" fill="#ff5a6e"/>
<text x="38" y="38" class="n">${xml(cut(d.name, 28))}</text><text x="38" y="56" class="h">@${xml(d.handle)}</text>
<text x="456" y="38" class="b" text-anchor="end">Nya Anime</text>
${stat(24, d.completed, 'просмотрено')}${stat(170, d.episodes, 'серий')}${stat(316, d.hours, 'часов')}
${now}</svg>`;
}
const svgHeaders = (status = 200) => ({
  status,
  headers: {
    'content-type': 'image/svg+xml; charset=utf-8',
    'cache-control': status === 200 ? 'public, max-age=600' : 'public, max-age=120',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
    'cross-origin-resource-policy': 'cross-origin',
  },
});
const hiddenSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="64" viewBox="0 0 480 64"><rect width="480" height="64" rx="16" fill="#17141f"/><text x="24" y="38" style="font-family:system-ui,sans-serif;font-size:14px;fill:#a79fb5">Профиль Nya Anime скрыт или статистика закрыта</text></svg>`;

// ---------- Маршруты ----------

type StatusPart = { key: string; label: string; ok: boolean | null; at: number | null; note?: string };
const JOBS: [string, string, number][] = [
  ['episodes', 'Проверка новых серий', 3600],
  ['notify', 'Уведомления', 3600],
  ['shikimori', 'Синхронизация Shikimori', 3600],
  ['weekly', 'Недельные отчёты', 8 * 86400],
];

export function registerToolRoutes(router: Router<Ctx>) {
  // Публичное состояние сервиса: без личных данных
  router.get('/api/status', async (_req, { env }) => {
    const t = now();
    const parts: StatusPart[] = [{ key: 'site', label: 'Сайт и API', ok: true, at: t }];
    const db = await env.DB.prepare('SELECT 1 AS one').first<{ one: number }>().then((r) => r?.one === 1).catch(() => false);
    parts.push({ key: 'db', label: 'База данных', ok: db, at: t });
    const catalog = await Promise.race([schedule().then((s) => s.length > 0), new Promise<boolean>((r) => setTimeout(() => r(false), 5000))]).catch(() => false);
    parts.push({ key: 'catalog', label: 'Каталог и расписание', ok: catalog, at: t });
    const marks = new Map<string, { at: number; ok: number }>();
    let errors = 0;
    if (db) {
      for (const m of (await env.DB.prepare('SELECT key, at, ok FROM status_marks').all<{ key: string; at: number; ok: number }>().catch(() => ({ results: [] as { key: string; at: number; ok: number }[] }))).results) marks.set(m.key, m);
      errors = (await env.DB.prepare('SELECT COALESCE(SUM(count), 0) AS n FROM client_errors WHERE last_at > ?').bind(t - 86400).first<{ n: number }>().catch(() => null))?.n ?? 0;
    }
    for (const [key, label, every] of JOBS) {
      const m = marks.get(key);
      // Нет свежей отметки дольше двух интервалов — считаем, что задача не запускалась
      parts.push({ key, label, ok: m ? !!m.ok && t - m.at < every * 2 : null, at: m?.at ?? null });
    }
    const ok = parts.every((p) => p.ok !== false);
    return json({ ok, checkedAt: t, parts, errors24h: errors });
  });

  // Ошибки из браузера: анонимно, коротко, с ограничением частоты
  router.post('/api/errors', async (req, { env }) => {
    const ip = req.headers.get('cf-connecting-ip') || 'unknown';
    await limitAction(env, 'err:' + (await sha256(ip)).slice(0, 16), 30, 3600, 'Слишком много отчётов');
    const b = await body<{ message?: unknown; stack?: unknown; path?: unknown }>(req, 8 * 1024);
    const message = scrubError(b.message, ERR_MSG);
    if (!message) throw bad('message');
    const stack = scrubError(b.stack, ERR_STACK) || null;
    const hash = (await sha256(message + '\n' + (stack?.split('\n').slice(0, 2).join('\n') ?? ''))).slice(0, 32);
    const t = now();
    await env.DB.prepare(`INSERT INTO client_errors (hash, message, stack, path, ua, count, first_at, last_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(hash) DO UPDATE SET count = MIN(count + 1, 1000000), last_at = excluded.last_at, path = excluded.path, ua = excluded.ua`)
      .bind(hash, message, stack, cleanPath(b.path), shortUa(req.headers.get('user-agent') || ''), t, t).run();
    return json({ ok: true });
  });

  // Виджет профиля для форумов и соцсетей: только открытый профиль с открытой статистикой
  router.get('/api/widget/:file', async (_req, { env }, { file }) => {
    const m = /^(.+)\.svg$/.exec(file || '');
    const handle = publicHandle(m?.[1] ?? '');
    if (!handle) return new Response(hiddenSvg(), svgHeaders(404));
    const p = await env.DB.prepare('SELECT user_id, handle, display_name, show_stats, lists_audience, list_prefs FROM social_profiles WHERE handle = ? AND enabled = 1 AND moderated = 0')
      .bind(handle).first<{ user_id: number; handle: string; display_name: string; show_stats: number; lists_audience: string | null; list_prefs: string | null }>();
    if (!p || !p.show_stats) return new Response(hiddenSvg(), svgHeaders(404));
    const s = await env.DB.prepare(`SELECT SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed, SUM(MAX(episode, 0)) AS episodes,
      SUM(MAX(episode, 0) * COALESCE(duration_min, 24)) AS minutes FROM entries WHERE user_id = ?`).bind(p.user_id).first<{ completed: number | null; episodes: number | null; minutes: number | null }>();
    let hidden: string[] = [];
    try { const lp = JSON.parse(p.list_prefs || '{}'); if (Array.isArray(lp.hidden)) hidden = lp.hidden; } catch { /* по умолчанию ничего не скрыто */ }
    const showWatching = p.lists_audience === 'all' && !hidden.includes('watching');
    const watching = showWatching
      ? (await env.DB.prepare("SELECT title FROM entries WHERE user_id = ? AND status = 'watching' ORDER BY updated_at DESC LIMIT 2").bind(p.user_id).all<{ title: string }>()).results.map((r) => r.title)
      : [];
    const svg = widgetSvg({ name: p.display_name, handle: p.handle, completed: s?.completed ?? 0, episodes: s?.episodes ?? 0, hours: Math.round((s?.minutes ?? 0) / 60), watching });
    return new Response(svg, svgHeaders());
  });

  // ---------- Админ: блокировки ----------
  router.get('/api/admin/bans', async (req, { env }) => {
    await requireAdmin(req, env);
    const rows = (await env.DB.prepare(`SELECT u.id, u.login, p.handle, u.banned_until AS until, u.ban_reason AS reason FROM users u LEFT JOIN social_profiles p ON p.user_id = u.id
      WHERE u.banned_until > ? ORDER BY u.banned_until`).bind(now()).all()).results;
    return json({ items: rows });
  });

  router.post('/api/admin/bans', async (req, { env }) => {
    const a = await requireAdmin(req, env);
    const b = await body<{ target?: unknown; days?: unknown; reason?: unknown }>(req);
    const target = typeof b.target === 'string' ? b.target.trim().replace(/^@/, '').toLowerCase().slice(0, 40) : '';
    const days = typeof b.days === 'number' && Number.isInteger(b.days) ? b.days : -1;
    if (!target) throw bad('Укажи псевдоним или логин');
    if (days < 0 || days > 365) throw bad('Срок: от 0 (снять) до 365 дней');
    const reason = typeof b.reason === 'string' ? b.reason.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    const u = await env.DB.prepare(`SELECT u.id, u.role FROM users u LEFT JOIN social_profiles p ON p.user_id = u.id WHERE p.handle = ?1 OR lower(u.login) = ?1 LIMIT 1`).bind(target).first<{ id: number; role: string }>();
    if (!u) throw notFound('Пользователь не найден');
    if (u.role === 'admin') throw bad('Нельзя ограничить администратора');
    const until = days ? now() + days * 86400 : null;
    await env.DB.prepare('UPDATE users SET banned_until = ?, ban_reason = ? WHERE id = ?').bind(until, days ? reason || null : null, u.id).run();
    await logMod(env, a.id, days ? 'ban' : 'unban', '@' + target, days ? `${days} дн.${reason ? ' — ' + reason : ''}` : '');
    return json({ ok: true, ban: await banOf(env, u.id) });
  });

  // ---------- Админ: фильтр слов ----------
  router.get('/api/admin/stop-words', async (req, { env }) => {
    await requireAdmin(req, env);
    const rows = (await env.DB.prepare('SELECT word, created_at AS createdAt FROM stop_words ORDER BY word').all<{ word: string; createdAt: number }>()).results;
    return json({ items: rows, max: STOP_MAX });
  });

  router.post('/api/admin/stop-words', async (req, { env }) => {
    const a = await requireAdmin(req, env);
    const b = await body<{ words?: unknown; remove?: unknown }>(req, 32 * 1024);
    const list = (Array.isArray(b.words) ? b.words : typeof b.words === 'string' ? b.words.split(/[\n,]/) : [])
      .filter((w): w is string => typeof w === 'string').map(normWord).filter((w) => w.length >= 2 && w.length <= STOP_LEN);
    const words = [...new Set(list)].slice(0, 100);
    if (!words.length) throw bad(`Слова: от 2 до ${STOP_LEN} символов`);
    if (b.remove === true) {
      await env.DB.batch(words.map((w) => env.DB.prepare('DELETE FROM stop_words WHERE word = ?').bind(w)));
    } else {
      const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM stop_words').first<{ n: number }>())?.n ?? 0;
      if (n + words.length > STOP_MAX) throw bad(`В списке не больше ${STOP_MAX} слов`);
      await env.DB.batch(words.map((w) => env.DB.prepare('INSERT OR IGNORE INTO stop_words (word, added_by, created_at) VALUES (?, ?, ?)').bind(w, a.id, now())));
    }
    resetStopWords();
    // Сами слова в журнал не пишем — только число
    await logMod(env, a.id, b.remove === true ? 'stopwords:remove' : 'stopwords:add', 'фильтр слов', `${words.length} шт.`);
    return json({ ok: true });
  });

  // ---------- Админ: журнал и ошибки ----------
  router.get('/api/admin/mod-log', async (req, { env }) => {
    await requireAdmin(req, env);
    const rows = (await env.DB.prepare(`SELECT l.id, l.action, l.target, l.note, l.created_at AS createdAt, COALESCE(p.handle, u.login) AS admin
      FROM mod_log l LEFT JOIN users u ON u.id = l.admin_id LEFT JOIN social_profiles p ON p.user_id = l.admin_id ORDER BY l.id DESC LIMIT 100`).all()).results;
    return json({ items: rows });
  });

  router.get('/api/admin/errors', async (req, { env }) => {
    await requireAdmin(req, env);
    const rows = (await env.DB.prepare('SELECT hash, message, stack, path, ua, count, first_at AS firstAt, last_at AS lastAt FROM client_errors ORDER BY last_at DESC LIMIT 100').all()).results;
    return json({ items: rows });
  });

  router.post('/api/admin/errors/clear', async (req, { env }) => {
    const a = await requireAdmin(req, env);
    await env.DB.prepare('DELETE FROM client_errors').run();
    await logMod(env, a.id, 'errors:clear', 'ошибки браузера');
    return json({ ok: true });
  });
}
