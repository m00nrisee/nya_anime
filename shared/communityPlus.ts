// Общие типы и правила пакета «Сообщество+» (п. 24–31): комнаты, моменты, клубы, опросы, челленджи, тир-листы.
import type { Author } from './community';

// ---------- Таймкоды ----------
/** «12:34» или «1:02:03» из секунд. */
export function fmtTimecode(sec: number) {
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(r).padStart(2, '0');
}
/** Разбор «12:34», «1:02:03», «754» → секунды; null — не похоже на время. */
export function parseTimecode(v: string): number | null {
  const t = v.trim();
  if (!/^\d{1,2}(:\d{1,2}){0,2}$/.test(t) && !/^\d{1,5}$/.test(t)) return null;
  const parts = t.split(':').map(Number);
  if (parts.slice(1).some((x) => x > 59)) return null;
  const sec = parts.reduce((a, x) => a * 60 + x, 0);
  return sec <= 6 * 3600 ? sec : null;
}

/** Таймкод, найденный в тексте комментария: позиция в строке и секунды. */
export interface TcMatch { start: number; end: number; sec: number }
const TC_IN_TEXT = /(?<![\d:.,])(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)(?![\d:])/g;
/** «20:12», «1:02:03» в тексте → таймкоды серии. Время длиннее серии (например, «23:40» при серии 24 мин) — не таймкод. */
export function findTimecodes(text: string, maxSec: number): TcMatch[] {
  const cap = maxSec > 0 ? maxSec + 30 : 3600;
  const out: TcMatch[] = [];
  for (const m of text.matchAll(TC_IN_TEXT)) {
    const h = m[1] ? Number(m[1]) : 0, mi = Number(m[2]), s = Number(m[3]);
    if (m[1] && mi > 59) continue;
    const sec = h * 3600 + mi * 60 + s;
    if (!sec || sec > cap) continue;
    out.push({ start: m.index!, end: m.index! + m[0].length, sec });
  }
  return out;
}

// ---------- Реакции к моменту серии ----------
export const MOMENT_EMOJI = ['😭', '😂', '🔥', '😱', '❤️', '🤯'] as const;
export type MomentEmoji = (typeof MOMENT_EMOJI)[number];
export const MOMENT_LABEL: Record<MomentEmoji, string> = { '😭': 'здесь плакали', '😂': 'здесь смеялись', '🔥': 'эпичный момент', '😱': 'неожиданно', '❤️': 'мило', '🤯': 'взрыв мозга' };
/** Секунды округляются до 10, чтобы реакции разных зрителей собирались в один момент. */
export const MOMENT_STEP = 10;
export interface Moment { sec: number; total: number; top: MomentEmoji; counts: Partial<Record<MomentEmoji, number>>; mine: MomentEmoji | null }
/** Обсуждаемый момент: сколько комментариев к серии упоминают это время (шаг MOMENT_STEP). */
export interface TalkMoment { sec: number; n: number }
export interface MomentsPage { episode: number; items: Moment[]; talk?: TalkMoment[] }

// ---------- Совместный просмотр ----------
/** Состояние плеера комнаты. position — секунды на момент stateAt (мс); если playing, текущая позиция = position + (now − stateAt)/1000. */
export interface RoomState { episode: number; playing: boolean; position: number; stateAt: number }
export interface RoomPause { byMe: boolean; canResume: boolean; requested: boolean; requestByMe: boolean }
export interface RoomWait { count: number; byMe: boolean }
export interface RoomCard { code: string; anime: Room["anime"]; episode: number; host: boolean }
export interface RoomMember { author: Author | null; host: boolean; online: boolean }
export interface RoomInviteFriend { author: Author; invited: boolean; inRoom: boolean }
export interface RoomMessage { id: number; author: Author | null; body: string; at: number; mine: boolean }
export interface Room {
  code: string;
  anime: { id: number; url: string; title: string; poster: string | null };
  state: RoomState;
  pause: RoomPause;
  waiting?: RoomWait;
  host: boolean;              // зритель — хост
  closed: boolean;
  members: RoomMember[];
  messages: RoomMessage[];
  serverNow: number;          // мс, чтобы клиент поправил расхождение часов
}
export const ROOM_MSG_MAX = 500;
/** Текущая позиция комнаты в секундах на момент now (мс). */
export function roomPosition(s: RoomState, now: number) {
  return s.playing ? s.position + Math.max(0, now - s.stateAt) / 1000 : s.position;
}

// ---------- Клубы ----------
export const CLUB_NAME_MAX = 60;
export const CLUB_ABOUT_MAX = 600;
export const CLUB_POST_MAX = 3000;
export interface ClubCard { slug: string; name: string; about: string; members: number; posts: number; joined: boolean; owner: Author | null }
export interface Club extends ClubCard { role: 'owner' | 'member' | null; createdAt: number; recentMembers: Author[] }
export interface ClubPost { id: number; author: Author | null; body: string; at: number; mine: boolean; poll: Poll | null }

// ---------- Опросы ----------
export const POLL_QUESTION_MAX = 140;
export const POLL_OPTION_MAX = 60;
export interface Poll { id: number; question: string; options: { text: string; votes: number }[]; total: number; voted: number | null }
export interface PollInput { question: string; options: string[] }

// ---------- Челленджи ----------
export type ChallengePeriod = 'month' | 'week';
export interface ChallengeDef { key: string; title: string; text: string; goal: number; period: ChallengePeriod; icon: string }
export const CHALLENGES: ChallengeDef[] = [
  { key: 'ep100', title: 'Сотня', text: '100 серий за месяц', goal: 100, period: 'month', icon: '💯' },
  { key: 'done3', title: 'Финишер', text: 'Досмотреть 3 тайтла за месяц', goal: 3, period: 'month', icon: '🏁' },
  { key: 'review1', title: 'Критик месяца', text: 'Написать рецензию за месяц', goal: 1, period: 'month', icon: '✍️' },
  { key: 'genres5', title: 'Всеядный', text: '5 разных жанров за неделю', goal: 5, period: 'week', icon: '🎨' },
  { key: 'streak7', title: 'Без пропусков', text: 'Смотреть каждый день 7 дней подряд', goal: 7, period: 'week', icon: '📅' },
];
export interface ChallengeProgress extends ChallengeDef { periodKey: string; value: number; done: boolean; endsAt: number }
export interface ChallengeAward { key: string; period: string; at: number }

/** Ключ месяца («2026-12») и недели ISO («2026-W51») по локальному времени. */
export function monthKey(localMs: number) { return new Date(localMs).toISOString().slice(0, 7); }
export function weekKey(localMs: number) {
  const d = new Date(localMs);
  const day = (d.getUTCDay() + 6) % 7; // пн = 0
  d.setUTCDate(d.getUTCDate() - day + 3); // четверг этой недели
  const y = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const w = 1 + Math.round(((d.getTime() - jan4.getTime()) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}
/** Границы текущего месяца/недели в unix-секундах (UTC), для пользователя со смещением off (сек). */
export function periodBounds(period: ChallengePeriod, t: number, off: number) {
  const l = new Date((t + off) * 1000);
  let start: number, end: number;
  if (period === 'month') {
    start = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), 1) / 1000;
    end = Date.UTC(l.getUTCFullYear(), l.getUTCMonth() + 1, 1) / 1000;
  } else {
    const day = (l.getUTCDay() + 6) % 7;
    start = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() - day) / 1000;
    end = start + 7 * 86400;
  }
  const key = period === 'month' ? monthKey(start * 1000) : weekKey(start * 1000);
  return { from: start - off, to: end - off, key };
}
/** Самая длинная серия подряд идущих дней из списка дней «YYYY-MM-DD». */
export function longestStreak(days: string[]) {
  const set = [...new Set(days)].sort();
  let best = 0, cur = 0, prev = 0;
  for (const d of set) {
    const t = Date.parse(d + 'T00:00:00Z') / 86400000;
    cur = t - prev === 1 ? cur + 1 : 1;
    prev = t;
    best = Math.max(best, cur);
  }
  return best;
}

// ---------- Тир-листы ----------
export const TIER_COLORS = ['#ff5a6e', '#ff9a4d', '#ffc94d', '#7fd36b', '#4dc3ff', '#9c73ff', '#c4bdd3', '#6b6577'];
export const DEFAULT_TIERS = [
  { label: 'S', color: '#ff5a6e' }, { label: 'A', color: '#ff9a4d' }, { label: 'B', color: '#ffc94d' },
  { label: 'C', color: '#7fd36b' }, { label: 'D', color: '#4dc3ff' },
];
export const TIER_LIMITS = { title: 80, tiers: 8, label: 12, items: 120 };
export interface TierItem { id: number; url: string; title: string; poster: string | null }
export interface Tier { label: string; color: string; items: TierItem[] }
export type TierKind = 'anime' | 'characters';
export interface TierListData { tiers: Tier[]; kind?: TierKind }
export interface TierList { id: number; title: string; author: Author | null; data: TierListData; createdAt: number; updatedAt: number; mine: boolean; count: number }
export interface TierListCard { id: number; title: string; author: Author | null; count: number; covers: string[]; updatedAt: number; kind?: TierKind }

/** Проверка и очистка тир-листа от клиента; бросает Error с понятным текстом. */
export function cleanTierList(raw: unknown): TierListData {
  const r = raw as { tiers?: unknown; kind?: unknown };
  const kind: TierKind = r?.kind === 'characters' ? 'characters' : 'anime';
  if (!r || !Array.isArray(r.tiers) || r.tiers.length < 1 || r.tiers.length > TIER_LIMITS.tiers) throw new Error(`Уровней: от 1 до ${TIER_LIMITS.tiers}`);
  const seen = new Set<number>();
  let total = 0;
  const tiers = r.tiers.map((t: any) => {
    const label = typeof t?.label === 'string' ? t.label.trim().slice(0, TIER_LIMITS.label) : '';
    if (!label) throw new Error('У каждого уровня должно быть название');
    const color = typeof t?.color === 'string' && /^#[0-9a-f]{6}$/i.test(t.color) ? t.color.toLowerCase() : TIER_COLORS[6];
    const items: TierItem[] = [];
    for (const x of Array.isArray(t?.items) ? t.items : []) {
      if (!x || !Number.isSafeInteger(x.id) || x.id < 1 || seen.has(x.id)) continue;
      if (typeof x.url !== 'string' || !/^[a-z0-9-]{1,120}$/.test(x.url) || typeof x.title !== 'string') continue;
      const poster = typeof x.poster === 'string' && x.poster.length <= 300 && (/^https:\/\/[a-z0-9.-]+\.(yani\.tv|yummy-ani\.me)\//i.test(x.poster) || /^https:\/\/shikimori\.(io|one)\/system\/characters\/original\/\d+\.(jpg|jpeg|png|webp)$/.test(x.poster)) ? x.poster : null;
      seen.add(x.id);
      items.push({ id: x.id, url: x.url, title: x.title.trim().slice(0, 200), poster });
      if (++total > TIER_LIMITS.items) throw new Error(`Не больше ${TIER_LIMITS.items} ${kind === 'characters' ? 'персонажей' : 'тайтлов'} в одном тир-листе`);
    }
    return { label, color, items };
  });
  return kind === 'characters' ? { tiers, kind } : { tiers };
}
