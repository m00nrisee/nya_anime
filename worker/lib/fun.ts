// Пакет «10 функций, которых нет у других»: капсула времени, гонка по тайтлу, ставка на оценку,
// «Кто ты как зритель», карта вкуса, аниме-паспорт, любимый персонаж, персонаж недели, кладбище дропов,
// секретные достижения и окно-поздравление. Описания и чистые расчёты — shared/fun.ts.
import type { Env } from '../env';
import type { Ctx } from '../routes';
import {
  CAPSULE_MAX, CAPSULES_PER_TITLE, EPITAPH_MAX, RACES_OPEN_MAX, SECRETS, genreShares, raceProgress, tasteOverlap, viewerType, weekEnds, weekOf,
  type Capsule, type CharWeekItem, type FavCharItem, type FreshAchievement, type Grave, type Passport, type Race, type RaceSide, type SecretId, type ViewerProfile,
} from '../../shared/fun';
import { tzOffset } from '../../shared/timezone';
import { currentUser, requireUser } from './auth';
import { limitAction } from './auth-limit';
import { animeCharacters } from './friendsPlus';
import { HttpError, bad, body, json, notFound, now, type Router } from './http';
import { pushNotice } from './notices';
import { publicHandle } from './social';
import { getAnime } from './yani';

const validId = (v: string | number) => (/^\d{1,12}$/.test(String(v)) && Number(v) > 0 ? Number(v) : null);
const cleanText = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max) : '');

type Prof = { user_id: number; handle: string; display_name: string; avatar: string | null; show_stats: number };
/** Открытый профиль по псевдониму и отношения со смотрящим. */
async function profileFor(env: Env, handle: string, viewer: number | null) {
  const h = publicHandle(handle);
  if (!h) throw notFound('Профиль не найден');
  const p = await env.DB.prepare('SELECT user_id, handle, display_name, avatar, show_stats FROM social_profiles WHERE handle = ? AND enabled = 1 AND moderated = 0').bind(h).first<Prof>();
  if (!p) throw notFound('Профиль не найден');
  const own = viewer === p.user_id;
  let mutual = false;
  if (viewer && !own) {
    const r = await env.DB.prepare(`SELECT EXISTS(SELECT 1 FROM social_follows WHERE follower_id = ?1 AND target_id = ?2) AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id = ?2 AND target_id = ?1) AS m,
      EXISTS(SELECT 1 FROM social_blocks WHERE (blocker_id = ?1 AND target_id = ?2) OR (blocker_id = ?2 AND target_id = ?1)) AS b`).bind(viewer, p.user_id).first<{ m: number; b: number }>();
    if (r?.b) throw notFound('Профиль не найден');
    mutual = !!r?.m;
  }
  return { p, own, mutual };
}
const needStats = (x: { p: Prof; own: boolean }) => { if (!x.own && !x.p.show_stats) throw new HttpError(403, 'Статистика скрыта владельцем профиля'); };

/** Дозаполняет студии и оценку сайта у старых записей (понемногу за запрос). */
async function backfill(env: Env, userId: number, where: string, limit: number) {
  const rows = (await env.DB.prepare(`SELECT anime_id FROM entries WHERE user_id = ? AND ${where} LIMIT ?`).bind(userId, limit).all<{ anime_id: number }>()).results;
  await Promise.all(rows.map(async (r) => {
    const a = await getAnime(r.anime_id).catch(() => null);
    const studios = JSON.stringify(a?.studios?.slice(0, 5) ?? []);
    const rating = a && typeof a.rating === 'number' && a.rating > 0 ? a.rating : 0;
    await env.DB.prepare('UPDATE entries SET studios = ?, site_rating = COALESCE(site_rating, ?) WHERE user_id = ? AND anime_id = ?').bind(studios, rating, userId, r.anime_id).run();
  }));
  return rows.length;
}

// ---------- Гонка: прогресс и завершение ----------
type RaceRow = { id: number; anime_id: number; title: string; url: string; poster: string | null; episodes: number; episode_sec: number; a_id: number; b_id: number; state: Race['state']; created_at: number; started_at: number | null; winner_id: number | null; finished_at: number | null };
async function sideProgress(env: Env, r: RaceRow, userId: number) {
  if (!r.started_at) return { sec: 0, pct: 0, reachedAt: null as number | null };
  // Время плеера после старта гонки (updated_at — миллисекунды)
  const rows = (await env.DB.prepare('SELECT episode, played_seconds AS played, updated_at AS at FROM kodik_watch_time WHERE user_id = ? AND anime_id = ? AND updated_at >= ?')
    .bind(userId, r.anime_id, r.started_at * 1000).all<{ episode: number; played: number; at: number }>()).results;
  return raceProgress(rows, r.episode_sec, r.episodes * r.episode_sec);
}
async function viewRace(env: Env, r: RaceRow, me: number): Promise<Race> {
  const rival = r.a_id === me ? r.b_id : r.a_id;
  const [pm, pr, people] = await Promise.all([
    sideProgress(env, r, me), sideProgress(env, r, rival),
    env.DB.prepare('SELECT user_id, handle, display_name, avatar FROM social_profiles WHERE user_id IN (?, ?)').bind(me, rival).all<{ user_id: number; handle: string; display_name: string; avatar: string | null }>(),
  ]);
  // Кто первым набрал 90% — победил. Проверяется при каждом просмотре гонки.
  if (r.state === 'active' && (pm.reachedAt !== null || pr.reachedAt !== null)) {
    const winner = pr.reachedAt === null || (pm.reachedAt !== null && pm.reachedAt <= pr.reachedAt) ? me : rival;
    const t = now();
    const done = await env.DB.prepare("UPDATE title_races SET state = 'done', winner_id = ?, finished_at = ? WHERE id = ? AND state = 'active'").bind(winner, t, r.id).run();
    if (done.meta.changes) {
      r = { ...r, state: 'done', winner_id: winner, finished_at: t };
      for (const [u, other] of [[me, rival], [rival, me]]) await pushNotice(env, { userId: u, actorId: other, kind: 'race', animeId: r.anime_id, data: { action: 'done', won: u === winner }, dedupe: `race:${r.id}:done:${u}` }).catch(() => undefined);
    }
  }
  const pick = (id: number, p: { sec: number; pct: number }): RaceSide => {
    const x = people.results.find((y) => y.user_id === id);
    return { handle: x?.handle ?? '', displayName: x?.display_name ?? 'Профиль закрыт', avatar: x?.avatar ?? null, sec: Math.round(p.sec), pct: Math.round(p.pct * 1000) / 10 };
  };
  return {
    id: r.id, anime: { id: r.anime_id, title: r.title, url: r.url, poster: r.poster }, state: r.state, totalSec: r.episodes * r.episode_sec,
    createdAt: r.created_at, startedAt: r.started_at, finishedAt: r.finished_at, me: pick(me, pm), rival: pick(rival, pr),
    mine: r.a_id === me ? 'host' : 'guest', won: r.state === 'done' ? r.winner_id === me : null,
  };
}

// ---------- Секретные достижения ----------
export async function secretsFor(env: Env, userId: number): Promise<Set<SecretId>> {
  const u = await env.DB.prepare('SELECT tz FROM users WHERE id = ?').bind(userId).first<{ tz: string | null }>();
  const off = tzOffset(u?.tz ?? null);
  const r = await env.DB.prepare(`SELECT
      EXISTS(SELECT 1 FROM watch_log WHERE user_id = ?1 AND (at + ?2) % 86400 < 300) AS midnight,
      EXISTS(SELECT 1 FROM entry_log l JOIN entries e ON e.user_id = l.user_id AND e.anime_id = l.anime_id WHERE l.user_id = ?1 AND l.action = 'status' AND l.before = '"dropped"' AND e.status = 'completed') AS phoenix,
      (SELECT COUNT(*) FROM score_bets b JOIN entries e ON e.user_id = b.user_id AND e.anime_id = b.anime_id WHERE b.user_id = ?1 AND e.score = b.guess) AS oracle,
      EXISTS(SELECT 1 FROM time_capsules WHERE user_id = ?1 AND opened_at IS NOT NULL) AS capsule,
      EXISTS(SELECT 1 FROM title_races WHERE winner_id = ?1) AS racer,
      EXISTS(SELECT 1 FROM entries WHERE user_id = ?1 AND status = 'completed' AND year > 1900 AND year < 1980) AS antique,
      EXISTS(SELECT 1 FROM entries WHERE user_id = ?1 AND score BETWEEN 1 AND 3 AND site_rating >= 8) AS harsh,
      (SELECT COUNT(*) FROM entries WHERE user_id = ?1 AND status = 'dropped' AND epitaph IS NOT NULL AND epitaph <> '') AS poet`)
    .bind(userId, off).first<Record<string, number>>();
  const studios = (await env.DB.prepare("SELECT studios FROM entries WHERE user_id = ? AND status = 'completed' AND studios IS NOT NULL").bind(userId).all<{ studios: string }>()).results;
  const per = new Map<string, number>();
  for (const s of studios) { try { for (const x of JSON.parse(s.studios)) if (typeof x === 'string') per.set(x, (per.get(x) ?? 0) + 1); } catch { /* битый JSON */ } }
  const out = new Set<SecretId>();
  if (r?.midnight) out.add('midnight');
  if (r?.phoenix) out.add('phoenix');
  if ((r?.oracle ?? 0) >= 3) out.add('oracle');
  if (r?.capsule) out.add('capsule');
  if (r?.racer) out.add('racer');
  if (r?.antique) out.add('antique');
  if (r?.harsh) out.add('harsh');
  if ((r?.poet ?? 0) >= 5) out.add('poet');
  if ([...per.values()].some((n) => n >= 5)) out.add('studio_fan');
  return out;
}
/** Новые секретные достижения → уведомление (оно же показывает окно-поздравление). */
export async function checkSecrets(env: Env, userId: number) {
  const got = await secretsFor(env, userId);
  const row = await env.DB.prepare('SELECT secret_state FROM users WHERE id = ?').bind(userId).first<{ secret_state: string | null }>();
  let prev: string[] = [];
  try { prev = row?.secret_state ? JSON.parse(row.secret_state) : []; } catch { prev = []; }
  const fresh = [...got].filter((id) => !prev.includes(id));
  if (!fresh.length) return;
  await env.DB.prepare('UPDATE users SET secret_state = ? WHERE id = ?').bind(JSON.stringify([...new Set([...prev, ...got])]), userId).run();
  for (const id of fresh) {
    const s = SECRETS.find((x) => x.id === id)!;
    await pushNotice(env, { userId, kind: 'achievement', data: { achievement: { id: 'secret:' + id, title: s.title, tier: 5 }, secret: true }, dedupe: 'secret:' + id });
  }
}

export function registerFun(router: Router<Ctx>) {
  // ===== Капсула времени =====
  router.get('/api/anime/:id/capsules', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const aid = validId(id);
    if (!aid) throw bad('Некорректный тайтл');
    const e = await env.DB.prepare('SELECT status FROM entries WHERE user_id = ? AND anime_id = ?').bind(u.id, aid).first<{ status: string }>();
    const completed = e?.status === 'completed';
    // Тайтл отмечен «Просмотрено» другим путём (импорт) — открываем при первом заходе
    if (completed) await env.DB.prepare('UPDATE time_capsules SET opened_at = ? WHERE user_id = ? AND anime_id = ? AND opened_at IS NULL').bind(now(), u.id, aid).run();
    const rows = (await env.DB.prepare('SELECT id, episode, body, created_at, opened_at FROM time_capsules WHERE user_id = ? AND anime_id = ? ORDER BY id').bind(u.id, aid).all<{ id: number; episode: number; body: string; created_at: number; opened_at: number | null }>()).results;
    const items: Capsule[] = rows.map((r) => ({ id: r.id, episode: r.episode, createdAt: r.created_at, openedAt: r.opened_at, body: r.opened_at ? r.body : null }));
    return json({ items, canWrite: !completed && rows.filter((r) => !r.opened_at).length < CAPSULES_PER_TITLE, completed });
  });

  router.post('/api/anime/:id/capsules', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const aid = validId(id);
    if (!aid) throw bad('Некорректный тайтл');
    const b = await body<{ body?: unknown }>(req);
    const text = cleanText(b.body, CAPSULE_MAX);
    if (text.length < 2) throw bad('Напиши хоть пару слов');
    await limitAction(env, 'capsule:' + u.id, 30, 86400, 'Слишком много капсул за день');
    const e = await env.DB.prepare('SELECT status, episode, title, url FROM entries WHERE user_id = ? AND anime_id = ?').bind(u.id, aid).first<{ status: string; episode: number; title: string; url: string }>();
    let meta = e;
    if (!meta) { const a = await getAnime(aid).catch(() => null); if (!a) throw notFound('Тайтл не найден'); meta = { status: 'planned', episode: 0, title: a.title, url: a.url }; }
    if (meta.status === 'completed') throw new HttpError(409, 'Тайтл уже просмотрен — капсулу пишут до финала');
    const sealed = await env.DB.prepare('SELECT COUNT(*) AS n FROM time_capsules WHERE user_id = ? AND anime_id = ? AND opened_at IS NULL').bind(u.id, aid).first<{ n: number }>();
    if ((sealed?.n ?? 0) >= CAPSULES_PER_TITLE) throw new HttpError(409, `Не больше ${CAPSULES_PER_TITLE} капсул на тайтл`);
    const r = await env.DB.prepare('INSERT INTO time_capsules (user_id, anime_id, title, url, episode, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(u.id, aid, meta.title, meta.url, meta.episode, text, now()).run();
    return json({ id: r.meta.last_row_id });
  });

  router.del('/api/capsules/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const cid = validId(id);
    if (!cid) throw bad('Некорректная капсула');
    const r = await env.DB.prepare('DELETE FROM time_capsules WHERE id = ? AND user_id = ? AND opened_at IS NULL').bind(cid, u.id).run();
    if (!r.meta.changes) throw notFound('Капсула не найдена');
    return json({ ok: true });
  });

  // ===== Гонка по тайтлу =====
  router.post('/api/races', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ handle?: unknown; animeId?: unknown }>(req);
    const aid = validId(typeof b.animeId === 'number' ? b.animeId : 0), h = publicHandle(b.handle);
    if (!aid || !h) throw bad('Выбери друга и тайтл');
    const t = await env.DB.prepare('SELECT user_id FROM social_profiles WHERE handle = ? AND enabled = 1 AND moderated = 0').bind(h).first<{ user_id: number }>();
    if (!t || t.user_id === u.id) throw notFound('Профиль не найден');
    const rel = await env.DB.prepare(`SELECT EXISTS(SELECT 1 FROM social_follows WHERE follower_id = ?1 AND target_id = ?2) AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id = ?2 AND target_id = ?1) AS m,
      EXISTS(SELECT 1 FROM social_blocks WHERE (blocker_id = ?1 AND target_id = ?2) OR (blocker_id = ?2 AND target_id = ?1)) AS b`).bind(u.id, t.user_id).first<{ m: number; b: number }>();
    if (!rel?.m || rel.b) throw new HttpError(403, 'Вызвать на гонку можно только друга');
    const a = await getAnime(aid).catch(() => null);
    if (!a) throw notFound('Тайтл не найден');
    const episodes = a.episodes?.count || (a.statusAlias === 'released' ? a.episodes?.aired : 0) || 0;
    if (!episodes) throw bad('У тайтла ещё неизвестно число серий — гонку начать нельзя');
    const open = await env.DB.prepare("SELECT COUNT(*) AS n, SUM(anime_id = ?2 AND (a_id = ?3 OR b_id = ?3)) AS same FROM title_races WHERE (a_id = ?1 OR b_id = ?1) AND state IN ('pending', 'active')").bind(u.id, aid, t.user_id).first<{ n: number; same: number | null }>();
    if (open?.same) throw new HttpError(409, 'С этим другом по этому тайтлу гонка уже идёт');
    if ((open?.n ?? 0) >= RACES_OPEN_MAX) throw new HttpError(409, `Не больше ${RACES_OPEN_MAX} гонок одновременно`);
    await limitAction(env, 'race:' + u.id, 20, 86400, 'Слишком много вызовов за день');
    const dur = Math.max(1, Math.min(300, a.durationMin || 24)) * 60;
    const r = await env.DB.prepare("INSERT INTO title_races (anime_id, title, url, poster, episodes, episode_sec, a_id, b_id, state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)")
      .bind(a.id, a.title, a.url, a.poster, episodes, dur, u.id, t.user_id, now()).run();
    await pushNotice(env, { userId: t.user_id, actorId: u.id, kind: 'race', animeId: a.id, data: { action: 'invite' }, dedupe: `race:${r.meta.last_row_id}:invite` });
    return json({ id: r.meta.last_row_id });
  });

  router.post('/api/races/:id/:action', async (req, { env }, { id, action }) => {
    const u = await requireUser(req, env);
    const rid = validId(id);
    if (!rid || !['accept', 'decline', 'cancel'].includes(action)) throw notFound('Не найдено');
    const r = await env.DB.prepare('SELECT * FROM title_races WHERE id = ? AND (a_id = ?2 OR b_id = ?2)').bind(rid, u.id).first<RaceRow>();
    if (!r) throw notFound('Гонка не найдена');
    if (action === 'accept' || action === 'decline') {
      if (r.b_id !== u.id || r.state !== 'pending') throw new HttpError(409, 'Этот вызов уже не ждёт ответа');
      const t = now();
      await env.DB.prepare('UPDATE title_races SET state = ?, started_at = ? WHERE id = ?').bind(action === 'accept' ? 'active' : 'declined', action === 'accept' ? t : null, rid).run();
      if (action === 'accept') await pushNotice(env, { userId: r.a_id, actorId: u.id, kind: 'race', animeId: r.anime_id, data: { action: 'start' }, dedupe: `race:${rid}:start` });
    } else {
      if (r.state !== 'pending' && r.state !== 'active') throw new HttpError(409, 'Гонка уже закончена');
      await env.DB.prepare("UPDATE title_races SET state = 'cancelled', finished_at = ? WHERE id = ?").bind(now(), rid).run();
    }
    return json({ ok: true });
  });

  router.get('/api/races', async (req, { env }) => {
    const u = await requireUser(req, env);
    const rows = (await env.DB.prepare(`SELECT * FROM title_races WHERE (a_id = ?1 OR b_id = ?1) AND (state IN ('pending', 'active') OR (state = 'done' AND finished_at > ?2)) ORDER BY CASE state WHEN 'active' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, id DESC LIMIT 20`)
      .bind(u.id, now() - 30 * 86400).all<RaceRow>()).results;
    return json({ items: await Promise.all(rows.map((r) => viewRace(env, r, u.id))) });
  });

  router.get('/api/anime/:id/races', async (req, { env }, { id }) => {
    const u = await currentUser(req, env);
    const aid = validId(id);
    if (!aid) throw bad('Некорректный тайтл');
    if (!u) return json({ items: [] });
    const rows = (await env.DB.prepare(`SELECT * FROM title_races WHERE anime_id = ?2 AND (a_id = ?1 OR b_id = ?1) AND (state IN ('pending', 'active') OR (state = 'done' AND finished_at > ?3)) ORDER BY id DESC LIMIT 5`)
      .bind(u.id, aid, now() - 14 * 86400).all<RaceRow>()).results;
    return json({ items: await Promise.all(rows.map((r) => viewRace(env, r, u.id))) });
  });

  // ===== Ставка на оценку =====
  router.get('/api/anime/:id/bet', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const aid = validId(id);
    if (!aid) throw bad('Некорректный тайтл');
    const r = await env.DB.prepare('SELECT (SELECT guess FROM score_bets WHERE user_id = ?1 AND anime_id = ?2) AS guess, (SELECT score FROM entries WHERE user_id = ?1 AND anime_id = ?2) AS score').bind(u.id, aid).first<{ guess: number | null; score: number | null }>();
    return json({ guess: r?.guess ?? null, score: r?.score ?? null, locked: r?.score != null });
  });

  router.put('/api/anime/:id/bet', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const aid = validId(id);
    if (!aid) throw bad('Некорректный тайтл');
    const b = await body<{ guess?: unknown }>(req);
    const g = b.guess === null ? null : typeof b.guess === 'number' && Number.isInteger(b.guess) && b.guess >= 1 && b.guess <= 10 ? b.guess : undefined;
    if (g === undefined) throw bad('Ставка — число от 1 до 10');
    const e = await env.DB.prepare('SELECT score FROM entries WHERE user_id = ? AND anime_id = ?').bind(u.id, aid).first<{ score: number | null }>();
    if (e?.score != null) throw new HttpError(409, 'Оценка уже поставлена — ставку менять нельзя');
    if (g === null) await env.DB.prepare('DELETE FROM score_bets WHERE user_id = ? AND anime_id = ?').bind(u.id, aid).run();
    else await env.DB.prepare('INSERT INTO score_bets (user_id, anime_id, guess, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, anime_id) DO UPDATE SET guess = excluded.guess').bind(u.id, aid, g, now()).run();
    return json({ guess: g, score: null, locked: false });
  });

  // ===== Кто ты как зритель =====
  router.get('/api/social/profiles/:handle/viewer', async (req, { env }, { handle }) => {
    const v = await currentUser(req, env);
    const x = await profileFor(env, handle, v?.id ?? null);
    needStats(x);
    const uid = x.p.user_id;
    await backfill(env, uid, 'score BETWEEN 1 AND 10 AND site_rating IS NULL', 12);
    const rows = (await env.DB.prepare('SELECT title, url, poster, score, site_rating AS site FROM entries WHERE user_id = ? AND score BETWEEN 1 AND 10 AND site_rating > 0').bind(uid).all<{ title: string; url: string; poster: string | null; score: number; site: number }>()).results;
    const vt = viewerType(rows);
    const bets = (await env.DB.prepare('SELECT b.guess, e.score FROM score_bets b JOIN entries e ON e.user_id = b.user_id AND e.anime_id = b.anime_id WHERE b.user_id = ? AND e.score BETWEEN 1 AND 10').bind(uid).all<{ guess: number; score: number }>()).results;
    const miss = bets.map((b) => b.guess - b.score);
    const avgMiss = miss.length ? Math.round((miss.reduce((a, c) => a + Math.abs(c), 0) / miss.length) * 10) / 10 : null;
    const signed = miss.length ? miss.reduce((a, c) => a + c, 0) / miss.length : 0;
    const out: ViewerProfile = {
      ...vt, rated: rows.length,
      disagree: [...rows].sort((a, b) => Math.abs(b.score - b.site) - Math.abs(a.score - a.site)).filter((r) => Math.abs(r.score - r.site) >= 1.5).slice(0, 3)
        .map((r) => ({ title: r.title, url: r.url, poster: r.poster, score: r.score, site: Math.round(r.site * 10) / 10 })),
      bets: { total: bets.length, exact: miss.filter((m) => m === 0).length, avgMiss, tendency: !miss.length ? null : signed >= 0.75 ? 'over' : signed <= -0.75 ? 'under' : 'fair' },
    };
    return json(out);
  });

  // ===== Карта вкуса (с другом) =====
  router.get('/api/social/profiles/:handle/tastemap', async (req, { env }, { handle }) => {
    const v = await currentUser(req, env);
    const x = await profileFor(env, handle, v?.id ?? null);
    needStats(x);
    const q = (id: number) => env.DB.prepare("SELECT genres FROM entries WHERE user_id = ? AND status IN ('completed', 'watching')").bind(id).all<{ genres: string | null }>().then((r) => genreShares(r.results));
    const them = await q(x.p.user_id);
    // Наложение — только своему и взаимному другу
    const mine = v && !x.own && x.mutual ? await q(v.id) : null;
    const pool = new Map<string, number>();
    for (const [k, val] of them.shares) pool.set(k, val);
    if (mine) for (const [k, val] of mine.shares) pool.set(k, Math.max(pool.get(k) ?? 0, val));
    const axes = [...pool].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k);
    const pick = (s: Map<string, number>) => axes.map((k) => Math.round((s.get(k) ?? 0) * 1000) / 1000);
    // Оси относительно профиля; «me» — профиль, «them» — смотрящий друг
    const a = pick(them.shares), b = mine ? pick(mine.shares) : null;
    return json({ axes, me: a, them: b, overlap: b ? tasteOverlap(a, b) : null, themName: mine ? 'Ты' : null, total: them.total });
  });

  // ===== Аниме-паспорт =====
  router.get('/api/social/profiles/:handle/passport', async (req, { env }, { handle }) => {
    const v = await currentUser(req, env);
    const x = await profileFor(env, handle, v?.id ?? null);
    needStats(x);
    const uid = x.p.user_id;
    await backfill(env, uid, "status = 'completed' AND studios IS NULL", 15);
    const rows = (await env.DB.prepare("SELECT studios, year, kind FROM entries WHERE user_id = ? AND status = 'completed'").bind(uid).all<{ studios: string | null; year: number | null; kind: string | null }>()).results;
    const studios = new Map<string, number>(), decades = new Map<number, number>(), formats = new Map<string, number>();
    let pending = 0;
    for (const r of rows) {
      if (r.studios === null) pending++;
      else { try { for (const s of JSON.parse(r.studios)) if (typeof s === 'string' && s) studios.set(s, (studios.get(s) ?? 0) + 1); } catch { /* битый JSON */ } }
      if (r.year && r.year > 1900) { const d = Math.floor(r.year / 10) * 10; decades.set(d, (decades.get(d) ?? 0) + 1); }
      if (r.kind) formats.set(r.kind, (formats.get(r.kind) ?? 0) + 1);
    }
    const sort = <K,>(m: Map<K, number>) => [...m].sort((a, b) => b[1] - a[1]);
    const out: Passport = {
      total: rows.length, pending,
      studios: sort(studios).slice(0, 60).map(([name, count]) => ({ name, count })),
      decades: [...decades].sort((a, b) => a[0] - b[0]).map(([decade, count]) => ({ decade, count })),
      formats: sort(formats).map(([kind, count]) => ({ kind, count })),
    };
    return json(out);
  });

  // ===== Любимый персонаж =====
  router.get('/api/anime/:id/fav-chars', async (req, { env }, { id }) => {
    const u = await currentUser(req, env);
    const aid = validId(id);
    if (!aid) throw bad('Некорректный тайтл');
    const top = (await env.DB.prepare('SELECT char_id AS charId, name, image, COUNT(*) AS votes FROM fav_characters WHERE anime_id = ? GROUP BY char_id ORDER BY votes DESC, name LIMIT 8').bind(aid).all<{ charId: number; name: string; image: string; votes: number }>()).results;
    const mine = u ? await env.DB.prepare('SELECT char_id FROM fav_characters WHERE user_id = ? AND anime_id = ?').bind(u.id, aid).first<{ char_id: number }>() : null;
    const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM fav_characters WHERE anime_id = ?').bind(aid).first<{ n: number }>();
    return json({ top, mine: mine?.char_id ?? null, total: total?.n ?? 0 });
  });

  router.put('/api/anime/:id/fav-char', async (req, { env, exec }, { id }) => {
    const u = await requireUser(req, env);
    const aid = validId(id);
    if (!aid) throw bad('Некорректный тайтл');
    const b = await body<{ charId?: unknown }>(req);
    if (b.charId === null) { await env.DB.prepare('DELETE FROM fav_characters WHERE user_id = ? AND anime_id = ?').bind(u.id, aid).run(); return json({ ok: true }); }
    const cid = typeof b.charId === 'number' ? validId(b.charId) : null;
    if (!cid) throw bad('Выбери персонажа');
    await limitAction(env, 'favchar:' + u.id, 60, 3600, 'Слишком часто — подожди немного');
    // Имя и картинку берём из списка персонажей тайтла, а не из запроса
    const c = (await animeCharacters(exec, aid)).find((x) => x.id === cid);
    if (!c) throw bad('Такого персонажа у тайтла нет');
    const a = await getAnime(aid).catch(() => null);
    if (!a) throw notFound('Тайтл не найден');
    await env.DB.prepare(`INSERT INTO fav_characters (user_id, anime_id, anime_title, anime_url, char_id, name, image, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, anime_id) DO UPDATE SET char_id = excluded.char_id, name = excluded.name, image = excluded.image, created_at = excluded.created_at`).bind(u.id, aid, a.title, a.url, c.id, c.title, c.poster, now()).run();
    return json({ ok: true });
  });

  router.get('/api/social/profiles/:handle/fav-chars', async (req, { env }, { handle }) => {
    const v = await currentUser(req, env);
    const x = await profileFor(env, handle, v?.id ?? null);
    needStats(x);
    const rows = (await env.DB.prepare('SELECT char_id, name, image, anime_title, anime_url FROM fav_characters WHERE user_id = ? ORDER BY created_at DESC LIMIT 60').bind(x.p.user_id).all<{ char_id: number; name: string; image: string; anime_title: string; anime_url: string }>()).results;
    const items: FavCharItem[] = rows.map((r) => ({ charId: r.char_id, name: r.name, image: r.image, anime: { title: r.anime_title, url: r.anime_url } }));
    return json({ items });
  });

  // ===== Персонаж недели =====
  router.get('/api/charweek', async (req, { env }) => {
    const u = await currentUser(req, env);
    const w = weekOf(now());
    const top = (await env.DB.prepare(`SELECT anime_id, anime_title, anime_url, char_id, name, image, COUNT(*) AS votes FROM char_week_votes WHERE week = ? GROUP BY anime_id, char_id ORDER BY votes DESC, MIN(created_at) LIMIT 10`).bind(w)
      .all<{ anime_id: number; anime_title: string; anime_url: string; char_id: number; name: string; image: string; votes: number }>()).results;
    const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM char_week_votes WHERE week = ?').bind(w).first<{ n: number }>();
    const mine = u ? await env.DB.prepare('SELECT anime_id, char_id FROM char_week_votes WHERE week = ? AND user_id = ?').bind(w, u.id).first<{ anime_id: number; char_id: number }>() : null;
    // Победители прошлых недель: лидер каждой недели
    const win = (await env.DB.prepare(`SELECT week, anime_id, anime_title, anime_url, char_id, name, image, votes FROM (
        SELECT week, anime_id, anime_title, anime_url, char_id, name, image, COUNT(*) AS votes, ROW_NUMBER() OVER (PARTITION BY week ORDER BY COUNT(*) DESC, MIN(created_at)) AS rn
        FROM char_week_votes WHERE week < ?1 AND week >= ?1 - 12 GROUP BY week, anime_id, char_id) WHERE rn = 1 ORDER BY week DESC`).bind(w)
      .all<{ week: number; anime_id: number; anime_title: string; anime_url: string; char_id: number; name: string; image: string; votes: number }>()).results;
    const item = (r: { anime_id: number; anime_title: string; anime_url: string; char_id: number; name: string; image: string; votes: number }): CharWeekItem =>
      ({ charId: r.char_id, name: r.name, image: r.image, votes: r.votes, anime: { id: r.anime_id, title: r.anime_title, url: r.anime_url } });
    return json({ week: w, endsAt: weekEnds(w), top: top.map(item), mine: mine ? { animeId: mine.anime_id, charId: mine.char_id } : null, winners: win.map((r) => ({ ...item(r), week: r.week })), total: total?.n ?? 0 });
  });

  router.post('/api/charweek/vote', async (req, { env, exec }) => {
    const u = await requireUser(req, env);
    const b = await body<{ animeId?: unknown; charId?: unknown }>(req);
    const aid = typeof b.animeId === 'number' ? validId(b.animeId) : null, cid = typeof b.charId === 'number' ? validId(b.charId) : null;
    if (!aid || !cid) throw bad('Выбери тайтл и персонажа');
    await limitAction(env, 'charweek:' + u.id, 30, 3600, 'Слишком часто — подожди немного');
    const a = await getAnime(aid).catch(() => null);
    if (!a) throw notFound('Тайтл не найден');
    if (a.statusAlias !== 'ongoing') throw bad('Голосуют за персонажей тайтлов, которые выходят сейчас');
    const c = (await animeCharacters(exec, aid)).find((x) => x.id === cid);
    if (!c) throw bad('Такого персонажа у тайтла нет');
    const w = weekOf(now());
    await env.DB.prepare(`INSERT INTO char_week_votes (week, user_id, anime_id, anime_title, anime_url, char_id, name, image, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(week, user_id) DO UPDATE SET anime_id = excluded.anime_id, anime_title = excluded.anime_title, anime_url = excluded.anime_url, char_id = excluded.char_id, name = excluded.name, image = excluded.image`)
      .bind(w, u.id, a.id, a.title, a.url, c.id, c.title, c.poster, now()).run();
    return json({ ok: true });
  });

  // ===== Кладбище дропов =====
  router.get('/api/cemetery', async (req, { env }) => {
    const u = await requireUser(req, env);
    const rows = (await env.DB.prepare("SELECT anime_id, title, url, poster, episode, episodes_total, epitaph, drop_reason, updated_at FROM entries WHERE user_id = ? AND status = 'dropped' ORDER BY updated_at DESC LIMIT 300").bind(u.id)
      .all<{ anime_id: number; title: string; url: string; poster: string | null; episode: number; episodes_total: number | null; epitaph: string | null; drop_reason: string | null; updated_at: number }>()).results;
    const items: Grave[] = rows.map((r) => ({ id: r.anime_id, title: r.title, url: r.url, poster: r.poster, episode: r.episode, total: r.episodes_total, epitaph: r.epitaph, reason: r.drop_reason, at: r.updated_at }));
    return json({ items });
  });

  router.put('/api/cemetery/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const aid = validId(id);
    if (!aid) throw bad('Некорректный тайтл');
    const b = await body<{ epitaph?: unknown }>(req);
    const text = cleanText(b.epitaph, EPITAPH_MAX).replace(/\n+/g, ' ');
    const r = await env.DB.prepare("UPDATE entries SET epitaph = ? WHERE user_id = ? AND anime_id = ? AND status = 'dropped'").bind(text || null, u.id, aid).run();
    if (!r.meta.changes) throw notFound('Тайтла нет среди брошенных');
    return json({ epitaph: text || null });
  });

  // ===== Секретные достижения =====
  router.get('/api/social/profiles/:handle/secrets', async (req, { env }, { handle }) => {
    const v = await currentUser(req, env);
    const x = await profileFor(env, handle, v?.id ?? null);
    needStats(x);
    const got = await secretsFor(env, x.p.user_id);
    // Условие секрета видит только его владелец: другим — лишь название открытого и «???» у закрытых
    const items = SECRETS.map((s) => (got.has(s.id) ? { ...s, text: x.own ? s.text : 'Открыто. Условие знает только владелец', unlocked: true } : { id: s.id, title: '???', text: x.own ? 'Секрет: условие откроется вместе с достижением' : 'Ещё не открыто', emoji: '❔', unlocked: false }));
    return json({ items, unlocked: got.size, total: SECRETS.length });
  });

  // ===== Окно-поздравление с достижением =====
  router.get('/api/achievements/fresh', async (req, { env }) => {
    const u = await requireUser(req, env);
    const row = await env.DB.prepare('SELECT ach_seen_id FROM users WHERE id = ?').bind(u.id).first<{ ach_seen_id: number | null }>();
    if (row?.ach_seen_id == null) {
      // Первый раз — старые достижения не поздравляем, только запоминаем, с какого места смотреть
      const m = await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM notices WHERE user_id = ?').bind(u.id).first<{ m: number }>();
      await env.DB.prepare('UPDATE users SET ach_seen_id = ? WHERE id = ?').bind(m?.m ?? 0, u.id).run();
      return json({ items: [] });
    }
    const rows = (await env.DB.prepare("SELECT id, data FROM notices WHERE user_id = ? AND kind = 'achievement' AND id > ? AND created_at > ? ORDER BY id LIMIT 3").bind(u.id, row.ach_seen_id, now() - 7 * 86400).all<{ id: number; data: string }>()).results;
    const items: FreshAchievement[] = rows.flatMap((r) => {
      let d: any = {};
      try { d = JSON.parse(r.data); } catch { return []; }
      const a = d?.achievement;
      if (!a || typeof a.title !== 'string') return [];
      const sid = typeof a.id === 'string' && a.id.startsWith('secret:') ? a.id.slice(7) : null;
      const s = sid ? SECRETS.find((x) => x.id === sid) : null;
      return [{ id: r.id, title: a.title, tier: Number(a.tier) || 1, achId: String(a.id), secret: !!s, ...(s ? { emoji: s.emoji, text: s.text } : {}) }];
    });
    return json({ items });
  });

  router.post('/api/achievements/fresh', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ upTo?: unknown }>(req);
    const up = typeof b.upTo === 'number' && Number.isSafeInteger(b.upTo) && b.upTo > 0 ? b.upTo : 0;
    await env.DB.prepare('UPDATE users SET ach_seen_id = MAX(COALESCE(ach_seen_id, 0), MIN(?, (SELECT COALESCE(MAX(id), 0) FROM notices WHERE user_id = ?))) WHERE id = ?').bind(up, u.id, u.id).run();
    return json({ ok: true });
  });
}
