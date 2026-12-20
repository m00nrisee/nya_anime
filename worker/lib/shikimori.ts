// Привязка аккаунта Shikimori (OAuth) и автоматический перенос списка в трекер.
// Токены хранятся зашифрованными; синхронизация идёт небольшими порциями, чтобы не упираться в лимиты Workers.
import type { Ctx } from '../routes';
import type { Env } from '../env';
import { randomToken, requireUser, currentUser } from './auth';
import { limitAction } from './auth-limit';
import { getEntry } from './entries';
import { HttpError, bad, body, json, now, type Router } from './http';
import { getAnime } from './yani';
import { matchOne, shikiStatus, writeImported } from './importRoutes';

export const SHIKI = 'https://shikimori.io';
/** Shikimori просит указывать в User-Agent название приложения. */
const UA = 'Nya Anime';
const STATE_TTL = 600;
/** Сколько записей обрабатывать за один шаг (ручной / по расписанию). */
export const STEP_MANUAL = 8;
const STEP_CRON = 6;
const RESYNC_AFTER = 6 * 3600;

export interface ShikiLinkRow {
  user_id: number; shiki_id: number; nickname: string; access_enc: string; refresh_enc: string; expires_at: number;
  auto: number; push?: number; cursor: number; last_sync_at: number | null; imported: number; error: string | null; created_at: number;
}

export const shikiConfigured = (env: Env) => !!(env.SHIKIMORI_CLIENT_ID && env.SHIKIMORI_CLIENT_SECRET);

// ---------- Шифрование токенов ----------
const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function tokenKey(env: Env) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('nya-shikimori-tokens:' + env.SHIKIMORI_CLIENT_SECRET));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function sealToken(env: Env, plain: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await tokenKey(env), enc.encode(plain)));
  return b64(iv) + '.' + b64(ct);
}
export async function openToken(env: Env, sealed: string) {
  const [iv, ct] = sealed.split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await tokenKey(env), unb64(ct));
  return new TextDecoder().decode(pt);
}

// ---------- Запросы к Shikimori ----------
async function tokenRequest(env: Env, params: Record<string, string>) {
  const res = await fetch(SHIKI + '/oauth/token', {
    method: 'POST',
    headers: { 'user-agent': UA, accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.SHIKIMORI_CLIENT_ID!, client_secret: env.SHIKIMORI_CLIENT_SECRET!, ...params }),
  });
  if (res.status === 400 || res.status === 401) throw new HttpError(401, 'Shikimori отозвал доступ — привяжи аккаунт заново');
  if (!res.ok) throw new HttpError(502, 'Shikimori не ответил, попробуй позже');
  const j: any = await res.json();
  if (typeof j?.access_token !== 'string' || typeof j?.refresh_token !== 'string') throw new HttpError(502, 'Shikimori прислал непонятный ответ');
  const ttl = typeof j.expires_in === 'number' && j.expires_in > 0 ? j.expires_in : 86400;
  return { access: j.access_token as string, refresh: j.refresh_token as string, expiresAt: now() + ttl - 120 };
}

async function api<T = any>(path: string, token?: string): Promise<T> {
  const res = await fetch(SHIKI + path, { headers: { 'user-agent': UA, accept: 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) } });
  if (res.status === 401) throw new HttpError(401, 'Shikimori отозвал доступ — привяжи аккаунт заново');
  if (res.status === 429) throw new HttpError(429, 'Shikimori просит подождать — синхронизация продолжится позже');
  if (!res.ok) throw new HttpError(502, 'Shikimori не ответил, попробуй позже');
  return res.json() as Promise<T>;
}

async function apiWrite<T = any>(method: 'PATCH' | 'POST', path: string, token: string, payload: unknown): Promise<T> {
  const res = await fetch(SHIKI + path, { method, headers: { 'user-agent': UA, accept: 'application/json', 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(payload) });
  if (res.status === 401) throw new HttpError(401, 'Shikimori отозвал доступ — привяжи аккаунт заново');
  if (res.status === 429) throw new HttpError(429, 'Shikimori просит подождать — синхронизация продолжится позже');
  if (!res.ok) throw new HttpError(502, 'Shikimori не принял изменение');
  return res.json().catch(() => ({})) as Promise<T>;
}

/** Наш статус → статус Shikimori. */
export const toShikiStatus = (s: string) => (s === 'paused' ? 'on_hold' : s);

type PushRow = { anime_id: number; tries: number };

/** Отправить в Shikimori до `budget` изменённых записей. Удаления не отправляются — только статус, серии и оценка. */
export async function pushStep(env: Env, link: ShikiLinkRow, token: string, budget: number) {
  const rows = (await env.DB.prepare('SELECT anime_id, tries FROM shiki_push WHERE user_id = ? ORDER BY at LIMIT ?').bind(link.user_id, budget).all<PushRow>()).results;
  let sent = 0;
  for (const r of rows) {
    const done = () => env.DB.prepare('DELETE FROM shiki_push WHERE user_id = ? AND anime_id = ?').bind(link.user_id, r.anime_id).run();
    try {
      const e = await getEntry(env, link.user_id, r.anime_id);
      if (!e) { await done(); continue; }
      const mapped = await env.DB.prepare('SELECT shiki_anime_id FROM shiki_map WHERE anime_id = ? LIMIT 1').bind(r.anime_id).first<{ shiki_anime_id: number }>();
      let target = mapped?.shiki_anime_id ?? 0;
      if (!target) { const a = await getAnime(r.anime_id); target = Number(a.shikimoriId || a.malId || 0); }
      if (!target) { await done(); continue; }
      const found = await api<any[]>(`/api/v2/user_rates?user_id=${link.shiki_id}&target_id=${target}&target_type=Anime`, token);
      const rate = Array.isArray(found) ? found[0] : null;
      // «Пересматриваю» на Shikimori равно нашему «Смотрю» — не сбиваем его
      const status = rate && shikiStatus(rate.status) === e.status ? rate.status : toShikiStatus(e.status);
      const fields: Record<string, unknown> = { status, episodes: e.episode, ...(e.score ? { score: e.score } : {}) };
      if (rate?.id) {
        if (rate.status !== status || rate.episodes !== e.episode || (e.score && rate.score !== e.score)) await apiWrite('PATCH', `/api/v2/user_rates/${int(rate.id, 1e12)}`, token, { user_rate: fields });
      } else await apiWrite('POST', '/api/v2/user_rates', token, { user_rate: { user_id: link.shiki_id, target_id: target, target_type: 'Anime', ...fields } });
      sent++;
      await done();
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 429)) throw err;
      if (r.tries >= 2) await done();
      else await env.DB.prepare('UPDATE shiki_push SET tries = tries + 1 WHERE user_id = ? AND anime_id = ?').bind(link.user_id, r.anime_id).run();
    }
  }
  return sent;
}

/** Действующий токен: при необходимости обновляем его и сохраняем новую пару. */
async function accessToken(env: Env, link: ShikiLinkRow) {
  if (link.expires_at > now()) return openToken(env, link.access_enc);
  const t = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: await openToken(env, link.refresh_enc) });
  const access_enc = await sealToken(env, t.access), refresh_enc = await sealToken(env, t.refresh);
  await env.DB.prepare('UPDATE shiki_links SET access_enc = ?, refresh_enc = ?, expires_at = ? WHERE user_id = ?').bind(access_enc, refresh_enc, t.expiresAt, link.user_id).run();
  Object.assign(link, { access_enc, refresh_enc, expires_at: t.expiresAt });
  return t.access;
}

const ts = (v: unknown) => { const n = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(n) ? Math.floor(n / 1000) : 0; };
const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

/** Забрать изменённые с прошлого раза записи списка в очередь. */
async function pull(env: Env, link: ShikiLinkRow, token: string) {
  const rates: any[] = [];
  for (let page = 1; page <= 10; page++) {
    const part = await api<any[]>(`/api/v2/user_rates?user_id=${link.shiki_id}&target_type=Anime&limit=1000&page=${page}`, token);
    if (!Array.isArray(part)) break;
    rates.push(...part);
    if (part.length < 1000) break;
  }
  let cursor = link.cursor;
  const fresh = rates
    .map((r) => ({ id: int(r?.target_id, 1e9), status: shikiStatus(r?.status), episodes: int(r?.episodes, 100000), score: int(r?.score, 10) || null, at: ts(r?.updated_at) }))
    .filter((r) => r.id && r.status && r.at > link.cursor);
  for (let i = 0; i < fresh.length; i += 20) {
    await env.DB.batch(fresh.slice(i, i + 20).map((r) => env.DB.prepare(
      `INSERT INTO shiki_queue (user_id, shiki_anime_id, status, episodes, score, remote_updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, shiki_anime_id) DO UPDATE SET status = excluded.status, episodes = excluded.episodes, score = excluded.score, remote_updated_at = excluded.remote_updated_at, tries = 0`,
    ).bind(link.user_id, r.id, r.status, r.episodes, r.score, r.at)));
  }
  for (const r of fresh) cursor = Math.max(cursor, r.at);
  await env.DB.prepare('UPDATE shiki_links SET cursor = ?, last_sync_at = ?, error = NULL WHERE user_id = ?').bind(cursor, now(), link.user_id).run();
  link.cursor = cursor;
}

type QueueRow = { shiki_anime_id: number; status: string; episodes: number; score: number | null; remote_updated_at: number; tries: number };

/** Один шаг синхронизации: при пустой очереди — забрать изменения, затем перенести до `budget` записей. */
export async function syncStep(env: Env, link: ShikiLinkRow, budget: number, force = false) {
  try {
    const token = await accessToken(env, link);
    if (link.push) await pushStep(env, link, token, budget);
    const queued = await env.DB.prepare('SELECT COUNT(*) AS n FROM shiki_queue WHERE user_id = ?').bind(link.user_id).first<{ n: number }>();
    if (!queued?.n && (force || !link.last_sync_at || now() - link.last_sync_at > 60)) await pull(env, link, token);
    const rows = (await env.DB.prepare('SELECT shiki_anime_id, status, episodes, score, remote_updated_at, tries FROM shiki_queue WHERE user_id = ? ORDER BY remote_updated_at LIMIT ?').bind(link.user_id, budget).all<QueueRow>()).results;
    if (rows.length) await process(env, link, rows);
  } catch (e) {
    const msg = e instanceof HttpError ? e.message : 'Синхронизация не удалась, попробуем позже';
    // Отозванный доступ — выключаем автосинхронизацию, чтобы не стучаться зря
    await env.DB.prepare('UPDATE shiki_links SET error = ?, auto = CASE WHEN ? THEN 0 ELSE auto END, last_sync_at = ? WHERE user_id = ?')
      .bind(msg, e instanceof HttpError && e.status === 401 ? 1 : 0, now(), link.user_id).run();
    throw e;
  }
}

async function process(env: Env, link: ShikiLinkRow, rows: QueueRow[]) {
  const ids = rows.map((r) => r.shiki_anime_id);
  const known = new Map<number, number>();
  for (const m of (await env.DB.prepare(`SELECT shiki_anime_id, anime_id FROM shiki_map WHERE shiki_anime_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ shiki_anime_id: number; anime_id: number }>()).results) known.set(m.shiki_anime_id, m.anime_id);
  const unknown = ids.filter((id) => !known.has(id));
  const titles = new Map<number, string[]>();
  if (unknown.length) {
    const list = await api<any[]>(`/api/animes?ids=${unknown.join(',')}&limit=50&censored=false`).catch(() => []);
    for (const a of Array.isArray(list) ? list : []) titles.set(int(a?.id, 1e9), [String(a?.russian || ''), String(a?.name || '')].filter(Boolean));
  }
  const t = now();
  for (const r of rows) {
    const done = () => env.DB.prepare('DELETE FROM shiki_queue WHERE user_id = ? AND shiki_anime_id = ?').bind(link.user_id, r.shiki_anime_id).run();
    try {
      let animeId = known.get(r.shiki_anime_id);
      if (animeId === undefined) {
        const hit = await matchOne(r.shiki_anime_id, titles.get(r.shiki_anime_id) ?? []);
        animeId = hit?.id ?? 0;
        await env.DB.prepare('INSERT OR REPLACE INTO shiki_map (shiki_anime_id, anime_id, checked_at) VALUES (?, ?, ?)').bind(r.shiki_anime_id, animeId, t).run();
      }
      if (!animeId) { await done(); continue; }
      const prev = await getEntry(env, link.user_id, animeId);
      // Если на Nya запись менялась позже, чем на Shikimori, — оставляем как есть
      if (prev && prev.updated_at >= r.remote_updated_at) { await done(); continue; }
      if (prev && prev.status === r.status && prev.episode === r.episodes && (r.score === null || prev.score === r.score)) { await done(); continue; }
      const a = await getAnime(animeId);
      await writeImported(env, link.user_id, a, prev, r.status as any, r.episodes, r.score, t);
      await env.DB.prepare('UPDATE shiki_links SET imported = imported + 1 WHERE user_id = ?').bind(link.user_id).run();
      await done();
    } catch {
      // Сбой каталога — попробуем ещё пару раз, потом пропускаем запись
      if (r.tries >= 2) await done();
      else await env.DB.prepare('UPDATE shiki_queue SET tries = tries + 1 WHERE user_id = ? AND shiki_anime_id = ?').bind(link.user_id, r.shiki_anime_id).run();
    }
  }
}

/** По расписанию: один привязанный аккаунт за запуск — тот, что ждёт дольше всех. */
export async function shikiCron(env: Env) {
  if (!shikiConfigured(env)) return;
  const link = await env.DB.prepare(
    `SELECT * FROM shiki_links l WHERE auto = 1 AND error IS NULL
       AND (last_sync_at IS NULL OR last_sync_at < ? OR EXISTS (SELECT 1 FROM shiki_queue q WHERE q.user_id = l.user_id)
         OR (push = 1 AND EXISTS (SELECT 1 FROM shiki_push p WHERE p.user_id = l.user_id)))
     ORDER BY COALESCE(last_sync_at, 0) LIMIT 1`,
  ).bind(now() - RESYNC_AFTER).first<ShikiLinkRow>();
  if (link) await syncStep(env, link, STEP_CRON).catch(() => console.warn('Shikimori sync failed'));
}

async function status(env: Env, userId: number) {
  const l = await env.DB.prepare('SELECT * FROM shiki_links WHERE user_id = ?').bind(userId).first<ShikiLinkRow>();
  if (!l) return { configured: shikiConfigured(env), link: null };
  const q = await env.DB.prepare('SELECT COUNT(*) AS n FROM shiki_queue WHERE user_id = ?').bind(userId).first<{ n: number }>();
  const pq = l.push ? await env.DB.prepare('SELECT COUNT(*) AS n FROM shiki_push WHERE user_id = ?').bind(userId).first<{ n: number }>() : null;
  return { configured: shikiConfigured(env), link: { nickname: l.nickname, auto: !!l.auto, push: !!l.push, pushPending: pq?.n ?? 0, lastSyncAt: l.last_sync_at, imported: l.imported, pending: q?.n ?? 0, error: l.error } };
}

export function registerShikimoriRoutes(router: Router<Ctx>) {
  router.get('/api/shikimori', async (req, { env }) => json(await status(env, (await requireUser(req, env)).id)));

  /** Начало привязки: уводим на страницу разрешения Shikimori. */
  router.get('/api/shikimori/connect', async (req, { env, url }) => {
    const u = await currentUser(req, env);
    if (!u) return Response.redirect(url.origin + '/login?next=' + encodeURIComponent('/settings#s-data'), 302);
    if (!shikiConfigured(env)) throw new HttpError(503, 'Привязка Shikimori ещё не настроена на сервере');
    await limitAction(env, 'shiki:connect:' + u.id, 10, 3600, 'Слишком много попыток привязки, попробуй через час');
    const state = randomToken(24);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM oauth_states WHERE user_id = ? OR expires_at < ?').bind(u.id, now()),
      env.DB.prepare('INSERT INTO oauth_states (state, user_id, expires_at) VALUES (?, ?, ?)').bind(state, u.id, now() + STATE_TTL),
    ]);
    const q = new URLSearchParams({ client_id: env.SHIKIMORI_CLIENT_ID!, redirect_uri: url.origin + '/api/shikimori/callback', response_type: 'code', scope: 'user_rates', state });
    return Response.redirect(SHIKI + '/oauth/authorize?' + q, 302);
  });

  /** Возврат с Shikimori: проверяем state, получаем токены, запоминаем аккаунт. */
  router.get('/api/shikimori/callback', async (req, { env, url }) => {
    const back = (r: string) => Response.redirect(url.origin + '/settings?shiki=' + r + '#s-data', 302);
    const u = await currentUser(req, env);
    const state = url.searchParams.get('state') || '';
    const st = state ? await env.DB.prepare('SELECT user_id, expires_at FROM oauth_states WHERE state = ?').bind(state).first<{ user_id: number; expires_at: number }>() : null;
    if (state) await env.DB.prepare('DELETE FROM oauth_states WHERE state = ?').bind(state).run();
    if (!u || !st || st.user_id !== u.id || st.expires_at < now()) return back('expired');
    if (url.searchParams.get('error')) return back('denied');
    const code = url.searchParams.get('code') || '';
    if (!code || !shikiConfigured(env)) return back('error');
    try {
      const t = await tokenRequest(env, { grant_type: 'authorization_code', code, redirect_uri: url.origin + '/api/shikimori/callback' });
      const me = await api<any>('/api/users/whoami', t.access);
      const shikiId = int(me?.id, 1e12), nickname = String(me?.nickname || '').slice(0, 60);
      if (!shikiId || !nickname) return back('error');
      const other = await env.DB.prepare('SELECT user_id FROM shiki_links WHERE shiki_id = ? AND user_id != ?').bind(shikiId, u.id).first();
      if (other) return back('taken');
      const access = await sealToken(env, t.access), refresh = await sealToken(env, t.refresh);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM shiki_queue WHERE user_id = ?').bind(u.id),
        env.DB.prepare(`INSERT INTO shiki_links (user_id, shiki_id, nickname, access_enc, refresh_enc, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET shiki_id = excluded.shiki_id, nickname = excluded.nickname, access_enc = excluded.access_enc, refresh_enc = excluded.refresh_enc,
            expires_at = excluded.expires_at, auto = 1, cursor = 0, last_sync_at = NULL, error = NULL`).bind(u.id, shikiId, nickname, access, refresh, t.expiresAt, now()),
      ]);
      return back('linked');
    } catch {
      return back('error');
    }
  });

  router.post('/api/shikimori/sync', async (req, { env }) => {
    const u = await requireUser(req, env);
    const link = await env.DB.prepare('SELECT * FROM shiki_links WHERE user_id = ?').bind(u.id).first<ShikiLinkRow>();
    if (!link) throw bad('Shikimori не привязан');
    if (!shikiConfigured(env)) throw new HttpError(503, 'Привязка Shikimori ещё не настроена на сервере');
    await limitAction(env, 'shiki:sync:' + u.id, 300, 3600, 'Слишком часто — синхронизация продолжится сама');
    const b = await body<{ full?: boolean }>(req).catch(() => ({}) as { full?: boolean });
    // «Полная» — пересобрать список с нуля (Nya-записи, изменённые позже, всё равно не трогаются)
    if (b.full) { await env.DB.prepare('UPDATE shiki_links SET cursor = 0 WHERE user_id = ?').bind(u.id).run(); link.cursor = 0; }
    await syncStep(env, link, STEP_MANUAL, !!b.full);
    return json(await status(env, u.id));
  });

  router.put('/api/shikimori', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ auto?: unknown; push?: unknown }>(req);
    if (b.auto === undefined && b.push === undefined) throw bad('auto');
    if (b.auto !== undefined) {
      if (typeof b.auto !== 'boolean') throw bad('auto');
      await env.DB.prepare('UPDATE shiki_links SET auto = ?, error = CASE WHEN ? THEN NULL ELSE error END WHERE user_id = ?').bind(b.auto ? 1 : 0, b.auto ? 1 : 0, u.id).run();
    }
    if (b.push !== undefined) {
      if (typeof b.push !== 'boolean') throw bad('push');
      // Выключение очищает очередь: старые изменения не уйдут неожиданно при следующем включении
      await env.DB.batch([
        env.DB.prepare('UPDATE shiki_links SET push = ? WHERE user_id = ?').bind(b.push ? 1 : 0, u.id),
        ...(b.push ? [] : [env.DB.prepare('DELETE FROM shiki_push WHERE user_id = ?').bind(u.id)]),
      ]);
    }
    return json(await status(env, u.id));
  });

  /** Отвязать: токены и очередь удаляются, перенесённые записи остаются в трекере. */
  router.del('/api/shikimori', async (req, { env }) => {
    const u = await requireUser(req, env);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM shiki_queue WHERE user_id = ?').bind(u.id),
      env.DB.prepare('DELETE FROM shiki_push WHERE user_id = ?').bind(u.id),
      env.DB.prepare('DELETE FROM shiki_links WHERE user_id = ?').bind(u.id),
    ]);
    return json(await status(env, u.id));
  });
}
