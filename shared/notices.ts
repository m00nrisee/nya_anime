// Уведомления на сайте и их настройки.
import type { Author } from './community';

/** follow — заявка в друзья, friend — заявку приняли. */
export type NoticeKind = 'reply' | 'post_comment' | 'like' | 'follow' | 'friend' | 'post_like' | 'episode' | 'achievement' | 'news' | 'stale' | 'rec' | 'room_invite' | 'race' | 'capsule';
export const NOTICE_KINDS: NoticeKind[] = ['reply', 'post_comment', 'like', 'follow', 'friend', 'post_like', 'news', 'episode', 'achievement', 'stale', 'rec', 'room_invite', 'race', 'capsule'];
export const NOTICE_LABEL: Record<NoticeKind, string> = {
  reply: 'Ответы на комментарии',
  post_comment: 'Комментарии к моим публикациям',
  like: 'Лайки комментариев',
  follow: 'Заявки в друзья',
  friend: 'Принятые заявки',
  post_like: 'Лайки новостей',
  news: 'Новости друзей',
  episode: 'Новые серии в моих списках',
  achievement: 'Новые достижения',
  stale: 'Напоминания о заброшенных тайтлах',
  rec: 'Советы друзей посмотреть тайтл',
  room_invite: 'Приглашения на совместный просмотр',
  race: 'Гонки с друзьями',
  capsule: 'Открытые капсулы времени',
};

export interface NotifyPrefs {
  types: Record<NoticeKind, boolean>;
  /** Всплывающее окно на сайте при новом уведомлении. */
  popup: boolean;
  /** Системное уведомление браузера, когда вкладка в фоне. */
  browser: boolean;
  /** Тихие часы (в поясе пользователя): без всплывающих и Telegram. */
  quiet: { on: boolean; from: number; to: number };
}
export const DEFAULT_NOTIFY: NotifyPrefs = {
  types: { reply: true, post_comment: true, like: true, follow: true, friend: true, post_like: true, news: true, episode: true, achievement: true, stale: true, rec: true, room_invite: true, race: true, capsule: true },
  popup: true,
  browser: false,
  quiet: { on: false, from: 23, to: 8 },
};

const hour = (v: unknown, d: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23 ? v : d);

/** Мягкое чтение из базы: неизвестное — по умолчанию. */
export function readNotifyPrefs(raw: unknown): NotifyPrefs {
  let v: any = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { v = null; } }
  v = v && typeof v === 'object' ? v : {};
  const types = { ...DEFAULT_NOTIFY.types };
  for (const k of NOTICE_KINDS) if (typeof v.types?.[k] === 'boolean') types[k] = v.types[k];
  return {
    types,
    popup: typeof v.popup === 'boolean' ? v.popup : DEFAULT_NOTIFY.popup,
    browser: typeof v.browser === 'boolean' ? v.browser : DEFAULT_NOTIFY.browser,
    quiet: { on: !!v.quiet?.on, from: hour(v.quiet?.from, 23), to: hour(v.quiet?.to, 8) },
  };
}

/** Строгая проверка ввода; null — ошибка. */
export function validNotifyPrefs(v: unknown): NotifyPrefs | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as any;
  if (!r.types || typeof r.types !== 'object' || NOTICE_KINDS.some((k) => typeof r.types[k] !== 'boolean')) return null;
  if (typeof r.popup !== 'boolean' || typeof r.browser !== 'boolean' || !r.quiet || typeof r.quiet.on !== 'boolean') return null;
  if (hour(r.quiet.from, -1) < 0 || hour(r.quiet.to, -1) < 0) return null;
  return readNotifyPrefs(r);
}

/** Час попадает в тихие часы (интервал может переходить через полночь). */
export function inQuiet(q: NotifyPrefs['quiet'], h: number) {
  if (!q.on || q.from === q.to) return false;
  return q.from < q.to ? h >= q.from && h < q.to : h >= q.from || h < q.to;
}

export interface Notice {
  id: number;
  kind: NoticeKind;
  actor: Author | null;
  comment: { id: number; excerpt: string; anime: { id?: number; url: string; title: string } } | null;
  post: { id: number; title: string } | null;
  anime: { url: string; title: string; poster: string | null } | null;
  /** Номер серии, достижение и прочее по типу. */
  data: { roomCode?: string; action?: "invite" | "start" | "done"; won?: boolean; episode?: number; count?: number; note?: string; achievement?: { id: string; title: string; tier: number } };
  /** Для заявки в друзья: принята ли она уже. */
  state?: 'pending' | 'friends' | null;
  at: number;
  seen: boolean;
}
