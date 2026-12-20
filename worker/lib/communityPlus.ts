// Сообщество+ (п. 24–30): моменты серий, совместный просмотр, клубы, опросы, челленджи, тир-листы.
// Плеер (интерфейс синхронизации комнаты, реакции на шкале) делает ChatGPT — здесь только API и правила.
import type { Ctx } from '../routes';
import type { Env } from '../env';
import type {
  ChallengeAward, ChallengeProgress, Club, ClubCard, ClubPost, Moment, MomentEmoji, Poll, PollInput, Room, RoomPause, RoomState, RoomInviteFriend, TierList, TierListCard,
} from '../../shared/communityPlus';
import {
  CHALLENGES, CLUB_ABOUT_MAX, CLUB_NAME_MAX, CLUB_POST_MAX, MOMENT_EMOJI, MOMENT_STEP, POLL_OPTION_MAX, POLL_QUESTION_MAX, ROOM_MSG_MAX, TIER_LIMITS,
  cleanTierList, longestStreak, periodBounds, roomPosition,
} from '../../shared/communityPlus';
import { tzOffset } from '../../shared/timezone';
import { currentUser, requireUser, type UserRow } from './auth';
import { limitAction } from './auth-limit';
import { cleanBody, hasLink, LINK_AGE, toAuthor } from './community';
import { accountAge, episodeParam, requireAuthor } from './communityRoutes';
import { HttpError, bad, body, intParam, json, notFound, now, type Router } from './http';
import { getAnime } from './yani';

const validId = (v: string) => (/^\d{1,12}$/.test(v) && Number(v) > 0 ? Number(v) : null);
const isAdmin = (u: UserRow | null) => u?.role === 'admin';
/** Поля профиля автора для toAuthor; таблица профилей — под псевдонимом p. */
const AUTHOR = 'p.handle, p.display_name, p.avatar, p.enabled, p.moderated, p.badge';
/** Автор не заблокирован зрителем (?1) и не скрыт модератором. */
const NOT_BLOCKED = (col: string) => `COALESCE(p.moderated, 0) = 0 AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE b.blocker_id = ?1 AND b.target_id = ${col})`;

async function checkLinks(env: Env, userId: number, text: string) {
  if (hasLink(text) && (await accountAge(env, userId)) < LINK_AGE) throw bad('Ссылки можно добавлять через три дня после регистрации');
}
function randomCode(n: number) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map((x) => abc[x % abc.length]).join('');
}

// ---------- Опросы ----------
function cleanPoll(raw: unknown): PollInput | null {
  if (raw === undefined || raw === null) return null;
  const r = raw as { question?: unknown; options?: unknown };
  const question = cleanBody(r.question, POLL_QUESTION_MAX);
  if (!question) throw bad(`Вопрос опроса: от 1 до ${POLL_QUESTION_MAX} символов`);
  if (!Array.isArray(r.options)) throw bad('Варианты ответа: от 2 до 8');
  const options = r.options.map((o) => cleanBody(o, POLL_OPTION_MAX)).filter((o): o is string => !!o);
  const uniq = [...new Set(options.map((o) => o.toLowerCase()))];
  if (options.length < 2 || options.length > 8 || uniq.length !== options.length) throw bad('Варианты ответа: от 2 до 8, без повторов');
  return { question, options };
}
async function createPoll(env: Env, kind: 'news' | 'club', ownerId: number, p: PollInput) {
  await env.DB.prepare('INSERT INTO polls (owner_kind, owner_id, question, options, created_at) VALUES (?, ?, ?, ?, ?)').bind(kind, ownerId, p.question, JSON.stringify(p.options), now()).run();
}
/** Опросы с итогами для набора записей. */
export async function loadPolls(env: Env, kind: 'news' | 'club', ids: number[], viewer: number): Promise<Map<number, Poll>> {
  const out = new Map<number, Poll>();
  if (!ids.length) return out;
  const rows = (await env.DB.prepare(`SELECT id, owner_id, question, options, (SELECT option FROM poll_votes v WHERE v.poll_id = polls.id AND v.user_id = ?1) AS voted
    FROM polls WHERE owner_kind = ?2 AND owner_id IN (${ids.map(() => '?').join(',')})`).bind(viewer, kind, ...ids).all<any>()).results;
  if (!rows.length) return out;
  const counts = (await env.DB.prepare(`SELECT poll_id, option, COUNT(*) AS n FROM poll_votes WHERE poll_id IN (${rows.map(() => '?').join(',')}) GROUP BY poll_id, option`).bind(...rows.map((r) => r.id)).all<any>()).results;
  for (const r of rows) {
    let opts: string[] = [];
    try { opts = JSON.parse(r.options); } catch { /* повреждённый опрос пропускаем */ }
    const options = opts.map((text, i) => ({ text, votes: counts.find((c) => c.poll_id === r.id && c.option === i)?.n ?? 0 }));
    out.set(r.owner_id, { id: r.id, question: r.question, options, total: options.reduce((a, o) => a + o.votes, 0), voted: r.voted ?? null });
  }
  return out;
}

// ---------- Комнаты ----------
const ROOM_TTL = 24 * 3600;
type RoomRow = { id: number; code: string; host_id: number; anime_id: number; anime_url: string; anime_title: string; anime_poster: string | null; episode: number; playing: number; position: number; state_at: number; created_at: number; closed_at: number | null; pause_owner_id: number | null; resume_request_by: number | null; wait_from: number | null };
const roomClosed = (r: RoomRow) => !!r.closed_at || now() - r.created_at > ROOM_TTL;
async function loadRoom(env: Env, code: string) {
  if (!/^[a-z0-9]{8}$/.test(code)) throw notFound('Комната не найдена');
  const r = await env.DB.prepare('SELECT * FROM watch_rooms WHERE code = ?').bind(code).first<RoomRow>();
  if (!r) throw notFound('Комната не найдена');
  return r;
}
const stateOf = (r: RoomRow): RoomState => ({ episode: r.episode, playing: !!r.playing, position: r.position, stateAt: r.state_at });

const pauseOf = (r: RoomRow, viewer: number): RoomPause => {
  const owner = r.pause_owner_id ?? r.host_id;
  if (r.wait_from != null) return { byMe: false, canResume: false, requested: r.resume_request_by != null, requestByMe: r.resume_request_by === viewer };
  return { byMe: !r.playing && owner === viewer, canResume: !r.playing && owner === viewer,
    requested: !r.playing && r.resume_request_by != null, requestByMe: !r.playing && r.resume_request_by === viewer };
};
// Release automatic pauses only after every current blocker has recovered or left.
async function releaseRoomWait(env: Env, id: number) {
  await env.DB.prepare(`UPDATE watch_rooms SET playing = 1, state_at = MAX(state_at + 1, ?), wait_from = NULL, resume_request_by = NULL
    WHERE id = ? AND closed_at IS NULL AND wait_from IS NOT NULL AND NOT EXISTS
    (SELECT 1 FROM watch_room_members m WHERE m.room_id = watch_rooms.id AND m.waiting_for = watch_rooms.wait_from AND m.seen_at > ?)`)
    .bind(Date.now(), id, now() - 30).run();
}
async function waitingOf(env: Env, r: RoomRow, viewer: number) {
  if (r.wait_from == null) return {count: 0, byMe: false};
  const w = await env.DB.prepare('SELECT COUNT(*) AS n, MAX(user_id = ?) AS mine FROM watch_room_members WHERE room_id = ? AND waiting_for = ? AND seen_at > ?')
    .bind(viewer, r.id, r.wait_from, now() - 30).first<{n:number;mine:number}>();
  return {count: w?.n ?? 0, byMe: !!w?.mine};
}
async function requireRoomMember(env: Env, r: RoomRow, viewer: number) {
  if (roomClosed(r)) throw new HttpError(410, 'Комната закрыта');
  if (viewer !== r.host_id && await env.DB.prepare('SELECT 1 FROM social_blocks WHERE (blocker_id = ?1 AND target_id = ?2) OR (blocker_id = ?2 AND target_id = ?1)').bind(viewer, r.host_id).first()) throw notFound('Комната не найдена');
  if (!await env.DB.prepare('SELECT 1 FROM watch_room_members WHERE room_id = ? AND user_id = ?').bind(r.id, viewer).first()) throw new HttpError(403, 'Сначала зайди в комнату');
}

// ---------- Клубы ----------
const TRANSLIT: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
export function clubSlug(name: string) {
  const base = [...name.toLowerCase()].map((c) => TRANSLIT[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return (base || 'club') + '-' + randomCode(4);
}
const CLUB_SELECT = `SELECT c.*, ${AUTHOR}, EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = c.id AND m.user_id = ?1) AS joined,
  (SELECT role FROM club_members m WHERE m.club_id = c.id AND m.user_id = ?1) AS my_role
  FROM clubs c LEFT JOIN social_profiles p ON p.user_id = c.owner_id`;
const toClubCard = (r: any): ClubCard => ({ slug: r.slug, name: r.name, about: r.about, members: r.members, posts: r.posts, joined: !!r.joined, owner: toAuthor(r) });
async function loadClub(env: Env, slug: string, viewer: number, admin: boolean) {
  if (!/^[a-z0-9-]{3,50}$/.test(slug)) throw notFound('Клуб не найден');
  const r = await env.DB.prepare(`${CLUB_SELECT} WHERE c.slug = ?2`).bind(viewer, slug).first<any>();
  if (!r || (r.state !== 'visible' && !admin)) throw notFound('Клуб не найден');
  return r;
}

// ---------- Челленджи ----------
async function challengeValue(env: Env, userId: number, key: string, from: number, to: number, off: number): Promise<number> {
  switch (key) {
    case 'ep100':
      return (await env.DB.prepare('SELECT COUNT(*) AS n FROM watch_log WHERE user_id = ? AND at >= ? AND at < ?').bind(userId, from, to).first<{ n: number }>())?.n ?? 0;
    case 'done3':
      return (await env.DB.prepare("SELECT COUNT(*) AS n FROM entries WHERE user_id = ? AND status = 'completed' AND completed_at >= ? AND completed_at < ?").bind(userId, from, to).first<{ n: number }>())?.n ?? 0;
    case 'review1':
      return (await env.DB.prepare("SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND kind = 'review' AND state = 'visible' AND created_at >= ? AND created_at < ?").bind(userId, from, to).first<{ n: number }>())?.n ?? 0;
    case 'genres5': {
      const rows = (await env.DB.prepare('SELECT DISTINCT e.genres FROM watch_log w JOIN entries e ON e.user_id = w.user_id AND e.anime_id = w.anime_id WHERE w.user_id = ? AND w.at >= ? AND w.at < ?').bind(userId, from, to).all<{ genres: string | null }>()).results;
      const set = new Set<string>();
      for (const r of rows) { try { for (const g of JSON.parse(r.genres || '[]')) if (typeof g === 'string') set.add(g); } catch { /* пусто */ } }
      return set.size;
    }
    case 'streak7': {
      const rows = (await env.DB.prepare('SELECT at FROM watch_log WHERE user_id = ? AND at >= ? AND at < ?').bind(userId, from, to).all<{ at: number }>()).results;
      return longestStreak(rows.map((r) => new Date((r.at + off) * 1000).toISOString().slice(0, 10)));
    }
  }
  return 0;
}

export function registerCommunityPlus(router: Router<Ctx>) {
  // ===== Реакции к моменту серии =====
  router.get('/api/anime/:id/moments', async (req, { env, url }, { id }) => {
    const aid = validId(id), ep = episodeParam(url.searchParams.get('episode'));
    if (!aid || !ep) throw bad('Нужны тайтл и серия');
    const u = await currentUser(req, env);
    const rows = (await env.DB.prepare(`SELECT m.sec, m.emoji, COUNT(*) AS n, SUM(m.user_id = ?3) AS mine FROM episode_moments m
      LEFT JOIN social_profiles p ON p.user_id = m.user_id WHERE m.anime_id = ?1 AND m.episode = ?2 AND COALESCE(p.moderated, 0) = 0
      GROUP BY m.sec, m.emoji`).bind(aid, ep, u?.id ?? 0).all<{ sec: number; emoji: MomentEmoji; n: number; mine: number }>()).results;
    const by = new Map<number, Moment>();
    for (const r of rows) {
      const m = by.get(r.sec) || { sec: r.sec, total: 0, top: r.emoji, counts: {}, mine: null };
      m.counts[r.emoji] = r.n;
      m.total += r.n;
      if ((m.counts[m.top] ?? 0) < r.n) m.top = r.emoji;
      if (r.mine) m.mine = r.emoji;
      by.set(r.sec, m);
    }
    const items = [...by.values()].sort((a, b) => b.total - a.total).slice(0, 40).sort((a, b) => a.sec - b.sec);
    // Обсуждаемые моменты: время, которое чаще всего упоминают в комментариях к серии
    const talk = (await env.DB.prepare(`SELECT CAST(c.timecode / ?3 AS INTEGER) * ?3 AS sec, COUNT(*) AS n FROM comments c LEFT JOIN social_profiles p ON p.user_id = c.user_id
      WHERE c.anime_id = ?1 AND c.episode = ?2 AND c.parent_id IS NULL AND c.timecode IS NOT NULL AND c.state = 'visible' AND COALESCE(p.moderated, 0) = 0
      GROUP BY 1 ORDER BY n DESC, sec LIMIT 12`).bind(aid, ep, MOMENT_STEP).all<{ sec: number; n: number }>()).results
      .map((r) => ({ sec: r.sec, n: r.n })).sort((a, b) => a.sec - b.sec);
    return json({ episode: ep, items, talk });
  });

  router.put('/api/anime/:id/moments', async (req, { env }, { id }) => {
    const aid = validId(id);
    if (!aid) throw bad('Некорректный тайтл');
    const u = await requireUser(req, env);
    const b = await body<{ episode?: unknown; sec?: unknown; emoji?: unknown }>(req);
    const ep = episodeParam(b.episode);
    if (!ep) throw bad('Некорректный номер серии');
    if (typeof b.sec !== 'number' || !Number.isFinite(b.sec) || b.sec < 0 || b.sec > 6 * 3600) throw bad('Некорректное время');
    const sec = Math.floor(b.sec / MOMENT_STEP) * MOMENT_STEP;
    if (b.emoji !== null && !MOMENT_EMOJI.includes(b.emoji as MomentEmoji)) throw bad('Такой реакции нет');
    // Отмечать можно только просмотренные серии — так реакции не становятся спойлером для тех, кто не смотрел
    const e = await env.DB.prepare('SELECT status, episode FROM entries WHERE user_id = ? AND anime_id = ?').bind(u.id, aid).first<{ status: string; episode: number }>();
    if (!e || (e.status !== 'completed' && e.episode < ep)) throw new HttpError(403, 'Реакции — только к просмотренным сериям');
    await limitAction(env, 'moment:' + u.id, 60, 3600, 'Слишком много реакций за час');
    if (b.emoji === null) await env.DB.prepare('DELETE FROM episode_moments WHERE anime_id = ? AND episode = ? AND sec = ? AND user_id = ?').bind(aid, ep, sec, u.id).run();
    else await env.DB.prepare('INSERT OR REPLACE INTO episode_moments (anime_id, episode, sec, user_id, emoji, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(aid, ep, sec, u.id, b.emoji, now()).run();
    return json({ ok: true, sec });
  });

  // ===== Совместный просмотр =====
  router.get('/api/rooms', async (req, { env }) => {
    const u = await requireUser(req, env);
    const rows = await env.DB.prepare(`SELECT w.* FROM watch_rooms w JOIN watch_room_members m ON m.room_id = w.id
      WHERE m.user_id = ?1 AND w.closed_at IS NULL AND w.created_at > ?2 AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE (b.blocker_id = ?1 AND b.target_id = w.host_id) OR (b.blocker_id = w.host_id AND b.target_id = ?1))
      ORDER BY w.created_at DESC LIMIT 30`).bind(u.id, now() - ROOM_TTL).all<RoomRow>();
    return json({items: rows.results.map(r => ({code:r.code, anime:{id:r.anime_id,url:r.anime_url,title:r.anime_title,poster:r.anime_poster},episode:r.episode,host:r.host_id===u.id}))});
  });

  router.post('/api/rooms', async (req, { env }) => {
    const { u } = await requireAuthor(req, env);
    const b = await body<{ animeId?: unknown; episode?: unknown }>(req);
    if (typeof b.animeId !== 'number' || !Number.isSafeInteger(b.animeId) || b.animeId < 1) throw bad('Некорректный тайтл');
    const ep = episodeParam(b.episode ?? 1);
    if (!ep) throw bad('Некорректный номер серии');
    await limitAction(env, 'room:day:' + u.id, 10, 86400, 'Не больше десяти комнат в день');
    const a = await getAnime(b.animeId).catch(() => null);
    if (!a) throw notFound('Тайтл не найден');
    // Одна открытая комната на хоста: старые закрываем
    await env.DB.prepare('UPDATE watch_rooms SET closed_at = ? WHERE host_id = ? AND closed_at IS NULL').bind(now(), u.id).run();
    const code = randomCode(8), t = now();
    const r = await env.DB.prepare('INSERT INTO watch_rooms (code, host_id, anime_id, anime_url, anime_title, anime_poster, episode, state_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(code, u.id, a.id, a.url, a.title.slice(0, 200), a.poster, ep, Date.now(), t).run();
    await env.DB.prepare('INSERT INTO watch_room_members (room_id, user_id, joined_at, seen_at) VALUES (?, ?, ?, ?)').bind(Number(r.meta.last_row_id), u.id, t, t).run();
    return json({ code });
  });

  router.get('/api/rooms/:code', async (req, { env, url }, { code }) => {
    const u = await requireUser(req, env);
    let r = await loadRoom(env, code);
    const after = intParam(url.searchParams.get('after'), 0, 0, 1e12);
    const t = now();
    if (!roomClosed(r)) {
      if (r.host_id !== u.id && (await env.DB.prepare('SELECT 1 FROM social_blocks WHERE (blocker_id = ?1 AND target_id = ?2) OR (blocker_id = ?2 AND target_id = ?1)').bind(u.id, r.host_id).first())) throw notFound('Комната не найдена');
      await env.DB.prepare('INSERT INTO watch_room_members (room_id, user_id, joined_at, seen_at) VALUES (?1, ?2, ?3, ?3) ON CONFLICT (room_id, user_id) DO UPDATE SET waiting_for = CASE WHEN seen_at <= ?3 - 30 THEN NULL ELSE waiting_for END, seen_at = ?3').bind(r.id, u.id, t).run();
    }
    if (r.wait_from != null && !roomClosed(r)) { await releaseRoomWait(env, r.id); r = await loadRoom(env, code); }
    const [members, messages] = await Promise.all([
      env.DB.prepare(`SELECT m.user_id, m.seen_at, ${AUTHOR} FROM watch_room_members m LEFT JOIN social_profiles p ON p.user_id = m.user_id WHERE m.room_id = ?2 AND ${NOT_BLOCKED('m.user_id')} ORDER BY m.joined_at LIMIT 50`).bind(u.id, r.id).all<any>(),
      env.DB.prepare(`SELECT x.id, x.user_id, x.body, x.created_at, ${AUTHOR} FROM watch_room_messages x LEFT JOIN social_profiles p ON p.user_id = x.user_id
        WHERE x.room_id = ?2 AND x.id > ?3 AND ${NOT_BLOCKED('x.user_id')} ORDER BY x.id DESC LIMIT 100`).bind(u.id, r.id, after).all<any>(),
    ]);
    const room: Room = {
      code: r.code, anime: { id: r.anime_id, url: r.anime_url, title: r.anime_title, poster: r.anime_poster },
      state: stateOf(r), pause: pauseOf(r, u.id), waiting: await waitingOf(env,r,u.id), host: r.host_id === u.id, closed: roomClosed(r),
      members: members.results.map((m) => ({ author: toAuthor(m), host: m.user_id === r.host_id, online: t - m.seen_at < 30 })),
      messages: messages.results.reverse().map((m) => ({ id: m.id, author: toAuthor(m), body: m.body, at: m.created_at, mine: m.user_id === u.id })),
      serverNow: Date.now(),
    };
    return json(room);
  });

  router.put('/api/rooms/:code/state', async (req, { env }, { code }) => {
    const u = await requireUser(req, env);
    const r = await loadRoom(env, code);
    await requireRoomMember(env, r, u.id);
    if (r.wait_from != null) throw new HttpError(409, 'Ожидание участников');
    const b = await body<{ episode?: unknown; playing?: unknown; position?: unknown; expectedStateAt?: unknown }>(req);
    if (b.expectedStateAt !== undefined && b.expectedStateAt !== r.state_at) throw new HttpError(409, 'Состояние комнаты изменилось');
    if (b.playing !== undefined && typeof b.playing !== 'boolean') throw bad('Некорректное состояние');
    const ep = b.episode === undefined ? r.episode : episodeParam(b.episode);
    if (!ep) throw bad('Некорректный номер серии');
    const playing = b.playing === undefined ? !!r.playing : b.playing;
    const host = r.host_id === u.id, owner = r.pause_owner_id ?? r.host_id;
    // Only the pause owner can resume; other actions cannot steal an existing pause.
    if (!r.playing && owner !== u.id) throw new HttpError(403, 'Продолжить может участник, поставивший на паузу');
    if (!host && (ep !== r.episode || b.playing === undefined || playing === !!r.playing)) throw new HttpError(403, 'Серией и перемоткой управляет хост');
    if (b.position !== undefined && (typeof b.position !== 'number' || !Number.isFinite(b.position) || b.position < 0 || b.position > 6 * 3600)) throw bad('Некорректная позиция');
    await limitAction(env, 'room:state:' + u.id, 120, 60, 'Слишком часто');
    const at = Math.max(Date.now(), r.state_at + 1);
    // A guest may pause/resume but cannot forge the shared playback position.
    const position = Math.round(Math.min(6 * 3600, ep !== r.episode ? (host && typeof b.position === 'number' ? b.position : 0) : host && typeof b.position === 'number' ? b.position : roomPosition(stateOf(r), at)) * 10) / 10;
    const pauseOwner = playing ? null : r.playing ? u.id : r.pause_owner_id ?? u.id;
    const request = playing || r.playing ? null : r.resume_request_by;
    const result = await env.DB.prepare('UPDATE watch_rooms SET episode = ?, playing = ?, position = ?, state_at = ?, pause_owner_id = ?, resume_request_by = CASE WHEN ? THEN NULL ELSE resume_request_by END WHERE id = ? AND state_at = ? AND closed_at IS NULL')
      .bind(ep, playing ? 1 : 0, position, at, pauseOwner, playing || !!r.playing ? 1 : 0, r.id, r.state_at).run();
    if (!result.meta.changes) throw new HttpError(409, 'Состояние комнаты изменилось');
    const next = { ...r, episode: ep, playing: playing ? 1 : 0, position, state_at: at, pause_owner_id: pauseOwner, resume_request_by: request };
    return json({ state: stateOf(next), pause: pauseOf(next, u.id) });
  });

  router.put('/api/rooms/:code/wait', async (req, { env }, { code }) => {
    const u = await requireUser(req, env);
    const r = await loadRoom(env, code);
    await requireRoomMember(env, r, u.id);
    const b = await body<{ waiting?: unknown; episode?: unknown; expectedStateAt?: unknown }>(req);
    if (typeof b.waiting !== 'boolean' || b.episode !== r.episode || typeof b.expectedStateAt !== 'number' || !Number.isSafeInteger(b.expectedStateAt)) throw bad('Некорректное состояние ожидания');
    if (b.expectedStateAt !== r.state_at && b.expectedStateAt !== r.wait_from) throw new HttpError(409, 'Состояние комнаты изменилось');
    await limitAction(env, 'room:wait:' + u.id, 30, 60, 'Слишком часто');
    const at = Math.max(Date.now(),r.state_at+1), t = now();
    if (b.waiting) {
      // Batch is atomic: capture the shared clock, then register the reporter.
      // Small rewind covers detection and polling latency; never use guest time.
      await env.DB.batch([
        env.DB.prepare(`UPDATE watch_rooms SET wait_from = state_at, playing = 0,
          position = MAX(position, MIN(21600, position + MAX(0, (? - state_at)/1000.0 - 5))),
          state_at = ?, pause_owner_id = NULL, resume_request_by = NULL
          WHERE id = ? AND playing = 1 AND episode = ? AND state_at = ? AND closed_at IS NULL`).bind(at,at,r.id,r.episode,b.expectedStateAt),
        env.DB.prepare(`UPDATE watch_room_members SET waiting_for = (SELECT wait_from FROM watch_rooms WHERE id = ?1), seen_at = ?2
          WHERE room_id = ?1 AND user_id = ?3 AND EXISTS (SELECT 1 FROM watch_rooms WHERE id = ?1 AND episode = ?4 AND wait_from IS NOT NULL AND (wait_from = ?5 OR state_at = ?5) AND closed_at IS NULL)`).bind(r.id,t,u.id,r.episode,b.expectedStateAt),
      ]);
    } else {
      await env.DB.prepare(`UPDATE watch_room_members SET waiting_for = NULL WHERE room_id = ? AND user_id = ? AND waiting_for = ?
        AND EXISTS (SELECT 1 FROM watch_rooms WHERE id = ? AND wait_from = ? AND episode = ?)`).bind(r.id,u.id,r.wait_from,r.id,r.wait_from,r.episode).run();
      await releaseRoomWait(env,r.id);
    }
    const next = await loadRoom(env,code);
    return json({state:stateOf(next),pause:pauseOf(next,u.id),waiting:await waitingOf(env,next,u.id)});
  });

  router.post('/api/rooms/:code/resume-request', async (req, { env }, { code }) => {
    const u = await requireUser(req, env);
    const r = await loadRoom(env, code);
    await requireRoomMember(env, r, u.id);
    const b = await body<{ expectedStateAt?: unknown }>(req);
    if (b.expectedStateAt !== undefined && b.expectedStateAt !== r.state_at) throw new HttpError(409, 'Состояние комнаты изменилось');
    if (r.playing || (r.wait_from != null ? (await waitingOf(env,r,u.id)).byMe : (r.pause_owner_id ?? r.host_id) === u.id)) throw new HttpError(409, 'Запрос не нужен');
    if (r.resume_request_by != null) return json({ pause: pauseOf(r, u.id) });
    await limitAction(env, 'room:resume-request:' + u.id, 12, 60, 'Слишком часто');
    const result = await env.DB.prepare('UPDATE watch_rooms SET resume_request_by = ? WHERE id = ? AND state_at = ? AND playing = 0 AND resume_request_by IS NULL AND closed_at IS NULL').bind(u.id, r.id, r.state_at).run();
    if (!result.meta.changes) throw new HttpError(409, 'Состояние комнаты изменилось');
    return json({ pause: pauseOf({ ...r, resume_request_by: u.id }, u.id) });
  });

  // Only mutual friends may receive invitations. Deduplication is per room and recipient.
  router.get('/api/rooms/:code/friends', async (req, { env }, { code }) => {
    const u = await requireUser(req, env);
    const r = await loadRoom(env, code);
    await requireRoomMember(env, r, u.id);
    const rows = await env.DB.prepare(`SELECT ${AUTHOR},
      EXISTS (SELECT 1 FROM notices n WHERE n.user_id = p.user_id AND n.dedupe = ?3) AS invited,
      EXISTS (SELECT 1 FROM watch_room_members m WHERE m.room_id = ?2 AND m.user_id = p.user_id AND m.seen_at > ?4) AS in_room
      FROM social_follows f JOIN social_follows b ON b.follower_id = f.target_id AND b.target_id = f.follower_id
      JOIN social_profiles p ON p.user_id = f.target_id
      WHERE f.follower_id = ?1 AND p.enabled = 1 AND p.moderated = 0
        AND NOT EXISTS (SELECT 1 FROM social_blocks s WHERE (s.blocker_id = ?1 AND s.target_id = p.user_id) OR (s.blocker_id = p.user_id AND s.target_id = ?1)
          OR (s.blocker_id = ?5 AND s.target_id = p.user_id) OR (s.blocker_id = p.user_id AND s.target_id = ?5))
      ORDER BY MAX(f.created_at, b.created_at) DESC LIMIT 300`).bind(u.id, r.id, 'room_invite:' + r.id, now() - 30, r.host_id).all<any>();
    const items: RoomInviteFriend[] = rows.results.flatMap(row => { const author = toAuthor(row); return author ? [{ author, invited: !!row.invited, inRoom: !!row.in_room }] : []; });
    return json({ items });
  });

  router.post('/api/rooms/:code/invite', async (req, { env }, { code }) => {
    const { u } = await requireAuthor(req, env);
    const r = await loadRoom(env, code);
    await requireRoomMember(env, r, u.id);
    const b = await body<{ handle?: unknown }>(req);
    if (typeof b.handle !== 'string' || !/^[a-z0-9_-]{1,40}$/.test(b.handle)) throw bad('Некорректный профиль');
    await limitAction(env, 'room:invite:' + u.id, 20, 60, 'Слишком много приглашений');
    const dedupe = 'room_invite:' + r.id;
    const data = JSON.stringify({ roomCode: r.code, anime: { url: r.anime_url, title: r.anime_title, poster: r.anime_poster } });
    // Atomic insert checks friendship, both block directions, membership, room lifetime and recipient preference.
    const result = await env.DB.prepare(`INSERT OR IGNORE INTO notices (user_id, kind, actor_id, anime_id, data, dedupe, created_at)
      SELECT p.user_id, 'room_invite', ?1, w.anime_id, ?4, ?5, ?6
      FROM watch_rooms w JOIN social_profiles p ON p.handle = ?3 JOIN users target ON target.id = p.user_id
      WHERE w.id = ?2 AND w.closed_at IS NULL AND w.created_at >= ?7
        AND p.user_id <> ?1 AND p.enabled = 1 AND p.moderated = 0
        AND EXISTS (SELECT 1 FROM watch_room_members m WHERE m.room_id = w.id AND m.user_id = ?1)
        AND EXISTS (SELECT 1 FROM social_follows f WHERE f.follower_id = ?1 AND f.target_id = p.user_id)
        AND EXISTS (SELECT 1 FROM social_follows f WHERE f.follower_id = p.user_id AND f.target_id = ?1)
        AND NOT EXISTS (SELECT 1 FROM social_blocks s WHERE (s.blocker_id = ?1 AND s.target_id = p.user_id) OR (s.blocker_id = p.user_id AND s.target_id = ?1)
          OR (s.blocker_id = w.host_id AND s.target_id = p.user_id) OR (s.blocker_id = p.user_id AND s.target_id = w.host_id)
          OR (s.blocker_id = ?1 AND s.target_id = w.host_id) OR (s.blocker_id = w.host_id AND s.target_id = ?1))
        AND NOT EXISTS (SELECT 1 FROM watch_room_members m WHERE m.room_id = w.id AND m.user_id = p.user_id AND m.seen_at > ?6 - 30)
        AND COALESCE(json_extract(target.notify_prefs, '$.types.room_invite'), 1) = 1`)
      .bind(u.id, r.id, b.handle, data, dedupe, now(), now() - ROOM_TTL).run();
    if (!result.meta.changes) throw new HttpError(409, 'Приглашение уже отправлено или недоступно');
    return json({ ok: true });
  });

  router.post('/api/rooms/:code/messages', async (req, { env }, { code }) => {
    const { u } = await requireAuthor(req, env);
    const r = await loadRoom(env, code);
    if (roomClosed(r)) throw new HttpError(410, 'Комната закрыта');
    const member = await env.DB.prepare('SELECT 1 FROM watch_room_members WHERE room_id = ? AND user_id = ?').bind(r.id, u.id).first();
    if (!member) throw new HttpError(403, 'Сначала зайди в комнату');
    const b = await body<{ body?: unknown }>(req);
    const text = cleanBody(b.body, ROOM_MSG_MAX);
    if (!text) throw bad(`Сообщение: от 1 до ${ROOM_MSG_MAX} символов`);
    await checkLinks(env, u.id, text);
    await limitAction(env, 'room:msg:' + u.id, 20, 60, 'Не так быстро');
    const res = await env.DB.prepare('INSERT INTO watch_room_messages (room_id, user_id, body, created_at) VALUES (?, ?, ?, ?)').bind(r.id, u.id, text, now()).run();
    return json({ id: Number(res.meta.last_row_id) });
  });

  router.post('/api/rooms/:code/close', async (req, { env }, { code }) => {
    const u = await requireUser(req, env);
    const r = await loadRoom(env, code);
    if (r.host_id !== u.id && !isAdmin(u)) throw new HttpError(403, 'Закрыть комнату может только хост');
    await env.DB.prepare('UPDATE watch_rooms SET closed_at = COALESCE(closed_at, ?) WHERE id = ?').bind(now(), r.id).run();
    return json({ ok: true });
  });

  // ===== Клубы =====
  router.get('/api/clubs', async (req, { env, url }) => {
    const u = await currentUser(req, env);
    const v = u?.id ?? 0;
    const q = (url.searchParams.get('q') || '').trim().slice(0, 60).toLowerCase();
    const mine = url.searchParams.get('mine') === '1';
    if (mine && !u) return json({ items: [] });
    // lower() в SQLite не понимает кириллицу — ищем в коде по последним активным клубам
    const rows = (await env.DB.prepare(`${CLUB_SELECT} WHERE c.state = 'visible'${mine ? ' AND EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = c.id AND m.user_id = ?1)' : ''}
      ORDER BY ${mine ? 'c.last_at DESC' : 'c.members DESC, c.last_at DESC'} LIMIT ${q ? 500 : 60}`).bind(v).all<any>()).results
      .filter((r) => !q || (r.name + ' ' + r.about).toLowerCase().includes(q)).slice(0, 60);
    return json({ items: rows.map(toClubCard) });
  });

  router.post('/api/clubs', async (req, { env }) => {
    const { u } = await requireAuthor(req, env);
    const b = await body<{ name?: unknown; about?: unknown }>(req);
    const name = cleanBody(b.name, CLUB_NAME_MAX)?.replace(/\n/g, ' ');
    if (!name || name.length < 3) throw bad(`Название клуба: от 3 до ${CLUB_NAME_MAX} символов`);
    const about = b.about === undefined || b.about === '' ? '' : cleanBody(b.about, CLUB_ABOUT_MAX);
    if (about === null) throw bad(`Описание: до ${CLUB_ABOUT_MAX} символов`);
    await checkLinks(env, u.id, name + ' ' + about);
    if ((await accountAge(env, u.id)) < 86400) throw new HttpError(403, 'Клуб можно создать через сутки после регистрации');
    await limitAction(env, 'club:day:' + u.id, 3, 86400, 'Не больше трёх клубов в день');
    const own = await env.DB.prepare('SELECT COUNT(*) AS n FROM clubs WHERE owner_id = ?').bind(u.id).first<{ n: number }>();
    if ((own?.n ?? 0) >= 10) throw bad('Можно владеть не больше чем десятью клубами');
    const slug = clubSlug(name), t = now();
    const r = await env.DB.prepare('INSERT INTO clubs (slug, name, about, owner_id, created_at, last_at) VALUES (?, ?, ?, ?, ?, ?)').bind(slug, name, about, u.id, t, t).run();
    await env.DB.prepare("INSERT INTO club_members (club_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)").bind(Number(r.meta.last_row_id), u.id, t).run();
    return json({ slug });
  });

  router.get('/api/clubs/:slug', async (req, { env }, { slug }) => {
    const u = await currentUser(req, env);
    const r = await loadClub(env, slug, u?.id ?? 0, isAdmin(u));
    const recent = (await env.DB.prepare(`SELECT ${AUTHOR} FROM club_members m JOIN social_profiles p ON p.user_id = m.user_id WHERE m.club_id = ?2 AND ${NOT_BLOCKED('m.user_id')} ORDER BY m.joined_at DESC LIMIT 12`).bind(u?.id ?? 0, r.id).all<any>()).results;
    const club: Club = { ...toClubCard(r), role: r.my_role ?? null, createdAt: r.created_at, recentMembers: recent.map(toAuthor).filter((a): a is NonNullable<typeof a> => !!a) };
    return json({ club, admin: isAdmin(u) });
  });

  router.put('/api/clubs/:slug', async (req, { env }, { slug }) => {
    const u = await requireUser(req, env);
    const r = await loadClub(env, slug, u.id, isAdmin(u));
    if (r.owner_id !== u.id && !isAdmin(u)) throw new HttpError(403, 'Изменить клуб может только создатель');
    const b = await body<{ name?: unknown; about?: unknown; hidden?: unknown }>(req);
    const name = b.name === undefined ? r.name : cleanBody(b.name, CLUB_NAME_MAX)?.replace(/\n/g, ' ');
    if (!name || name.length < 3) throw bad(`Название клуба: от 3 до ${CLUB_NAME_MAX} символов`);
    const about = b.about === undefined ? r.about : b.about === '' ? '' : cleanBody(b.about, CLUB_ABOUT_MAX);
    if (about === null) throw bad(`Описание: до ${CLUB_ABOUT_MAX} символов`);
    await checkLinks(env, u.id, name + ' ' + about);
    // Скрыть клуб может только модерация
    const state = isAdmin(u) && typeof b.hidden === 'boolean' ? (b.hidden ? 'hidden' : 'visible') : r.state;
    await env.DB.prepare('UPDATE clubs SET name = ?, about = ?, state = ? WHERE id = ?').bind(name, about, state, r.id).run();
    return json({ ok: true });
  });

  router.del('/api/clubs/:slug', async (req, { env }, { slug }) => {
    const u = await requireUser(req, env);
    const r = await loadClub(env, slug, u.id, isAdmin(u));
    if (r.owner_id !== u.id && !isAdmin(u)) throw new HttpError(403, 'Удалить клуб может только создатель');
    await env.DB.prepare("DELETE FROM polls WHERE owner_kind = 'club' AND owner_id IN (SELECT id FROM club_posts WHERE club_id = ?)").bind(r.id).run();
    await env.DB.prepare('DELETE FROM clubs WHERE id = ?').bind(r.id).run();
    return json({ ok: true });
  });

  router.post('/api/clubs/:slug/join', async (req, { env }, { slug }) => {
    const u = await requireUser(req, env);
    const r = await loadClub(env, slug, u.id, false);
    if (await env.DB.prepare('SELECT 1 FROM social_blocks WHERE (blocker_id = ?1 AND target_id = ?2) OR (blocker_id = ?2 AND target_id = ?1)').bind(u.id, r.owner_id).first()) throw new HttpError(403, 'Вступить в этот клуб нельзя');
    await limitAction(env, 'club:join:' + u.id, 30, 3600, 'Слишком часто');
    const res = await env.DB.prepare("INSERT OR IGNORE INTO club_members (club_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)").bind(r.id, u.id, now()).run();
    if (res.meta.changes) await env.DB.prepare('UPDATE clubs SET members = members + 1 WHERE id = ?').bind(r.id).run();
    return json({ ok: true });
  });

  router.del('/api/clubs/:slug/join', async (req, { env }, { slug }) => {
    const u = await requireUser(req, env);
    const r = await loadClub(env, slug, u.id, false);
    if (r.owner_id === u.id) throw bad('Создатель не может выйти из своего клуба — его можно только удалить');
    const res = await env.DB.prepare('DELETE FROM club_members WHERE club_id = ? AND user_id = ?').bind(r.id, u.id).run();
    if (res.meta.changes) await env.DB.prepare('UPDATE clubs SET members = MAX(1, members - 1) WHERE id = ?').bind(r.id).run();
    return json({ ok: true });
  });

  router.get('/api/clubs/:slug/posts', async (req, { env, url }, { slug }) => {
    const u = await currentUser(req, env);
    const v = u?.id ?? 0;
    const r = await loadClub(env, slug, v, isAdmin(u));
    const before = intParam(url.searchParams.get('before'), 0, 0, 1e12);
    const rows = (await env.DB.prepare(`SELECT x.id, x.user_id, x.body, x.created_at, ${AUTHOR} FROM club_posts x LEFT JOIN social_profiles p ON p.user_id = x.user_id
      WHERE x.club_id = ?2 AND x.state = 'visible' AND (?3 = 0 OR x.id < ?3) AND ${NOT_BLOCKED('x.user_id')} ORDER BY x.id DESC LIMIT 21`).bind(v, r.id, before).all<any>()).results;
    const page = rows.slice(0, 20);
    const polls = await loadPolls(env, 'club', page.map((x) => x.id), v);
    const items: ClubPost[] = page.map((x) => ({ id: x.id, author: toAuthor(x), body: x.body, at: x.created_at, mine: x.user_id === v, poll: polls.get(x.id) ?? null }));
    return json({ items, nextCursor: rows.length > 20 ? page[page.length - 1].id : null, canModerate: r.owner_id === v || isAdmin(u) });
  });

  router.post('/api/clubs/:slug/posts', async (req, { env }, { slug }) => {
    const { u } = await requireAuthor(req, env);
    const r = await loadClub(env, slug, u.id, false);
    if (!r.joined) throw new HttpError(403, 'Писать могут только участники клуба');
    const b = await body<{ body?: unknown; poll?: unknown }>(req);
    const text = cleanBody(b.body, CLUB_POST_MAX);
    if (!text) throw bad(`Запись: от 1 до ${CLUB_POST_MAX} символов`);
    const poll = cleanPoll(b.poll);
    await checkLinks(env, u.id, text + ' ' + (poll ? poll.question + ' ' + poll.options.join(' ') : ''));
    await limitAction(env, 'club:post:min:' + u.id, 3, 60, 'Не так быстро: подожди минуту');
    await limitAction(env, 'club:post:day:' + u.id, 50, 86400, 'Дневной лимит записей исчерпан');
    const t = now();
    const res = await env.DB.prepare('INSERT INTO club_posts (club_id, user_id, body, created_at) VALUES (?, ?, ?, ?)').bind(r.id, u.id, text, t).run();
    const pid = Number(res.meta.last_row_id);
    if (poll) await createPoll(env, 'club', pid, poll);
    await env.DB.prepare('UPDATE clubs SET posts = posts + 1, last_at = ? WHERE id = ?').bind(t, r.id).run();
    return json({ id: pid });
  });

  router.del('/api/clubs/:slug/posts/:id', async (req, { env }, { slug, id }) => {
    const u = await requireUser(req, env);
    const r = await loadClub(env, slug, u.id, isAdmin(u));
    const pid = validId(id);
    const p = pid ? await env.DB.prepare("SELECT user_id FROM club_posts WHERE id = ? AND club_id = ? AND state = 'visible'").bind(pid, r.id).first<{ user_id: number }>() : null;
    if (!p) throw notFound('Запись не найдена');
    if (p.user_id !== u.id && r.owner_id !== u.id && !isAdmin(u)) throw new HttpError(403, 'Удалить запись может автор или создатель клуба');
    await env.DB.prepare("UPDATE club_posts SET state = 'deleted' WHERE id = ?").bind(pid).run();
    await env.DB.prepare('UPDATE clubs SET posts = MAX(0, posts - 1) WHERE id = ?').bind(r.id).run();
    return json({ ok: true });
  });

  // ===== Опросы =====
  router.get('/api/polls', async (req, { env, url }) => {
    const kind = url.searchParams.get('kind');
    if (kind !== 'news' && kind !== 'club') throw bad('kind');
    const ids = (url.searchParams.get('ids') || '').split(',').map(Number).filter((x) => Number.isSafeInteger(x) && x > 0).slice(0, 50);
    const u = await currentUser(req, env);
    const polls = await loadPolls(env, kind, ids, u?.id ?? 0);
    return json({ items: Object.fromEntries(polls) });
  });

  router.put('/api/news/:id/poll', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const pid = validId(id);
    const p = pid ? await env.DB.prepare("SELECT user_id, kind FROM posts WHERE id = ? AND state = 'visible'").bind(pid).first<{ user_id: number; kind: string }>() : null;
    if (!p) throw notFound('Новость не найдена');
    if (p.user_id !== u.id) throw new HttpError(403, 'Опрос добавляет автор новости');
    if (p.kind !== 'news' && p.kind !== 'official') throw bad('Опрос можно добавить только к новости');
    const poll = cleanPoll((await body<{ poll?: unknown }>(req)).poll);
    if (!poll) throw bad('Опрос пустой');
    await checkLinks(env, u.id, poll.question + ' ' + poll.options.join(' '));
    const old = await env.DB.prepare("SELECT id, (SELECT COUNT(*) FROM poll_votes v WHERE v.poll_id = polls.id) AS n FROM polls WHERE owner_kind = 'news' AND owner_id = ?").bind(pid).first<{ id: number; n: number }>();
    if (old?.n) throw new HttpError(409, 'В опросе уже голосовали — менять его нельзя');
    if (old) await env.DB.prepare('DELETE FROM polls WHERE id = ?').bind(old.id).run();
    await createPoll(env, 'news', pid!, poll);
    return json({ poll: (await loadPolls(env, 'news', [pid!], u.id)).get(pid!) ?? null });
  });

  router.post('/api/polls/:id/vote', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const pid = validId(id);
    const p = pid ? await env.DB.prepare('SELECT id, owner_kind, owner_id, options FROM polls WHERE id = ?').bind(pid).first<{ id: number; owner_kind: 'news' | 'club'; owner_id: number; options: string }>() : null;
    if (!p) throw notFound('Опрос не найден');
    const b = await body<{ option?: unknown }>(req);
    let n = 0;
    try { n = (JSON.parse(p.options) as unknown[]).length; } catch { /* пусто */ }
    if (b.option === null) await env.DB.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?').bind(p.id, u.id).run();
    else {
      if (typeof b.option !== 'number' || !Number.isInteger(b.option) || b.option < 0 || b.option >= n) throw bad('Такого варианта нет');
      await limitAction(env, 'poll:' + u.id, 60, 3600, 'Слишком часто');
      await env.DB.prepare('INSERT OR REPLACE INTO poll_votes (poll_id, user_id, option, created_at) VALUES (?, ?, ?, ?)').bind(p.id, u.id, b.option, now()).run();
    }
    return json({ poll: (await loadPolls(env, p.owner_kind, [p.owner_id], u.id)).get(p.owner_id) ?? null });
  });

  // ===== Челленджи =====
  router.get('/api/challenges', async (req, { env }) => {
    const u = await requireUser(req, env);
    const t = now(), off = tzOffset(u.tz, t);
    const items: ChallengeProgress[] = [];
    for (const c of CHALLENGES) {
      const { from, to, key } = periodBounds(c.period, t, off);
      const value = await challengeValue(env, u.id, c.key, from, to, off);
      const done = value >= c.goal;
      if (done) await env.DB.prepare('INSERT OR IGNORE INTO challenge_awards (user_id, key, period, at) VALUES (?, ?, ?, ?)').bind(u.id, c.key, key, t).run();
      items.push({ ...c, periodKey: key, value: Math.min(value, c.goal), done, endsAt: to });
    }
    const awards = (await env.DB.prepare('SELECT key, period, at FROM challenge_awards WHERE user_id = ? ORDER BY at DESC LIMIT 200').bind(u.id).all<ChallengeAward>()).results;
    return json({ items, awards });
  });

  // ===== Тир-листы =====
  const TL_SELECT = `SELECT t.*, ${AUTHOR} FROM tierlists t LEFT JOIN social_profiles p ON p.user_id = t.user_id`;
  const tlCount = (d: { tiers: { items: unknown[] }[] }) => d.tiers.reduce((a, x) => a + x.items.length, 0);
  const parseTl = (s: string) => { try { return JSON.parse(s); } catch { return { tiers: [] }; } };

  router.get('/api/tierlists', async (req, { env, url }) => {
    const u = await currentUser(req, env);
    const v = u?.id ?? 0;
    const mine = url.searchParams.get('mine') === '1';
    const handle = (url.searchParams.get('handle') || '').toLowerCase();
    const before = intParam(url.searchParams.get('before'), 0, 0, 1e12);
    const where = mine ? 't.user_id = ?1' : handle ? `p.handle = ?3 AND t.state = 'visible' AND p.enabled = 1 AND ${NOT_BLOCKED('t.user_id')}` : `t.state = 'visible' AND p.enabled = 1 AND ${NOT_BLOCKED('t.user_id')}`;
    if (mine && !u) return json({ items: [], nextCursor: null });
    const rows = (await env.DB.prepare(`${TL_SELECT} WHERE ${where} AND (?2 = 0 OR t.id < ?2) ORDER BY t.id DESC LIMIT 25`).bind(v, before, ...(handle && !mine ? [handle] : [])).all<any>()).results;
    const page = rows.slice(0, 24);
    const items: TierListCard[] = page.map((r) => {
      const d = parseTl(r.data);
      const covers = d.tiers.flatMap((x: any) => x.items).map((x: any) => x.poster).filter(Boolean).slice(0, 4);
      return { id: r.id, title: r.title, author: toAuthor(r), count: tlCount(d), covers, kind: d.kind === 'characters' ? 'characters' : 'anime', updatedAt: r.updated_at };
    });
    return json({ items, nextCursor: rows.length > 24 ? page[page.length - 1].id : null });
  });

  router.get('/api/tierlists/:id', async (req, { env }, { id }) => {
    const u = await currentUser(req, env);
    const tid = validId(id);
    const r = tid ? await env.DB.prepare(`${TL_SELECT} WHERE t.id = ?`).bind(tid).first<any>() : null;
    const own = !!r && r.user_id === u?.id;
    if (!r || (!own && (r.state !== 'visible' || !toAuthor(r) && !isAdmin(u)))) throw notFound('Тир-лист не найден');
    const data = parseTl(r.data);
    const tl: TierList = { id: r.id, title: r.title, author: toAuthor(r), data, createdAt: r.created_at, updatedAt: r.updated_at, mine: own, count: tlCount(data) };
    return json({ tierlist: tl });
  });

  async function readTl(req: Request) {
    const b = await body<{ title?: unknown; data?: unknown }>(req, 64 * 1024);
    const title = cleanBody(b.title, TIER_LIMITS.title)?.replace(/\n/g, ' ');
    if (!title || title.length < 2) throw bad(`Название: от 2 до ${TIER_LIMITS.title} символов`);
    let data;
    try { data = cleanTierList(b.data); } catch (e: any) { throw bad(e.message); }
    return { title, data };
  }

  router.post('/api/tierlists', async (req, { env }) => {
    const { u } = await requireAuthor(req, env);
    const { title, data } = await readTl(req);
    await checkLinks(env, u.id, title + ' ' + data.tiers.map((x) => x.label).join(' '));
    await limitAction(env, 'tier:day:' + u.id, 10, 86400, 'Не больше десяти тир-листов в день');
    const t = now();
    const r = await env.DB.prepare('INSERT INTO tierlists (user_id, title, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(u.id, title, JSON.stringify(data), t, t).run();
    return json({ id: Number(r.meta.last_row_id) });
  });

  router.put('/api/tierlists/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const tid = validId(id);
    const r = tid ? await env.DB.prepare('SELECT user_id FROM tierlists WHERE id = ?').bind(tid).first<{ user_id: number }>() : null;
    if (!r || r.user_id !== u.id) throw notFound('Тир-лист не найден');
    const { title, data } = await readTl(req);
    await checkLinks(env, u.id, title + ' ' + data.tiers.map((x) => x.label).join(' '));
    await limitAction(env, 'tier:edit:' + u.id, 60, 3600, 'Слишком часто');
    await env.DB.prepare('UPDATE tierlists SET title = ?, data = ?, updated_at = ? WHERE id = ?').bind(title, JSON.stringify(data), now(), tid).run();
    return json({ ok: true });
  });

  router.del('/api/tierlists/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const tid = validId(id);
    const r = tid ? await env.DB.prepare('SELECT user_id FROM tierlists WHERE id = ?').bind(tid).first<{ user_id: number }>() : null;
    if (!r || (r.user_id !== u.id && !isAdmin(u))) throw notFound('Тир-лист не найден');
    if (r.user_id === u.id) await env.DB.prepare('DELETE FROM tierlists WHERE id = ?').bind(tid).run();
    else await env.DB.prepare("UPDATE tierlists SET state = 'hidden' WHERE id = ?").bind(tid).run();
    return json({ ok: true });
  });
}
