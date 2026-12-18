// Типы сообщества: комментарии, личные сообщения, уведомления, расширенный профиль.
import type { Status } from './types';

export type DmPolicy = 'all' | 'mutual' | 'none';
export const DM_POLICY_LABEL: Record<DmPolicy, string> = { all: 'Все с профилем', mutual: 'Только взаимные подписки', none: 'Никто' };

/** Кратко об авторе: то, что видно рядом с комментарием или в списке диалогов. */
export interface Author { handle: string; displayName: string; avatar: string | null }

export const COMMENT_MAX = 2000;
export const MESSAGE_MAX = 2000;
export const BIO_MAX = 300;

export type CommentReason = 'spam' | 'offensive' | 'spoiler' | 'other';
export const COMMENT_REASON_LABEL: Record<CommentReason, string> = { spam: 'Спам или реклама', offensive: 'Оскорбления', spoiler: 'Спойлер без пометки', other: 'Другое' };

export interface Comment {
  id: number;
  parentId: number | null;
  author: Author | null;        // null — профиль автора закрыт
  replyTo: Author | null;
  body: string;                 // пусто, если комментарий удалён или скрыт
  spoiler: boolean;
  state: 'visible' | 'deleted' | 'hidden';
  likes: number;
  liked: boolean;
  replies: number;
  createdAt: number;
  editedAt: number | null;
  mine: boolean;
  /** Только в ленте и в профиле: к какому тайтлу комментарий. */
  anime?: { id: number; url: string; title: string };
}
export interface CommentThread extends Comment { latest: Comment[] }
export interface CommentPage { total: number; items: CommentThread[]; nextCursor: number | null; me: CommenterState }
/** Может ли текущий посетитель писать: гость, нет профиля, профиль закрыт или скрыт модератором. */
export type CommenterState = { state: 'guest' | 'no_profile' | 'disabled' | 'moderated' | 'ok'; author: Author | null; admin: boolean };

export interface DmThread {
  peer: Author;
  last: { body: string; mine: boolean; at: number; deleted: boolean } | null;
  unread: number;
  lastAt: number;
}
export interface DmMessage { id: number; mine: boolean; body: string; deleted: boolean; at: number }
export interface DmConversation {
  peer: Author & { dmPolicy: DmPolicy };
  canSend: boolean;
  reason: string | null;        // почему нельзя написать
  messages: DmMessage[];
  nextCursor: number | null;
}

export type NotificationKind = 'reply' | 'like' | 'follow';
export interface Notice {
  id: number;
  kind: NotificationKind;
  actor: Author;
  comment: { id: number; excerpt: string; anime: { url: string; title: string } } | null;
  at: number;
  seen: boolean;
}
export interface Counts { messages: number; notifications: number; handle: string | null; avatar?: string | null }

export interface ProfileListItem { id: number; url: string; title: string; poster: string | null; episode: number; total: number | null; year?: number | null }
export type ProfileLists = Partial<Record<Status, ProfileListItem[]>> & { counts: Partial<Record<Status, number>> };

export interface ProfileExtra {
  /** Вид списков, который выбрал владелец (посетитель может переключить у себя). */
  listPrefs: ListPrefs;
  /** Списки закрыты для этого посетителя. */
  listsHidden: boolean;
  bio: string;
  avatar: string | null;
  joinedAt: number | null;
  followers: number;
  following: number;
  comments: number;
  lists: ProfileLists | null;
  canMessage: boolean;
  /** Обзор: только если владелец открыл статистику. */
  overview: ProfileOverview | null;
}

export interface ProfileOverview {
  /** Лучшие досмотренные (оценки не показываются); только при открытых списках. */
  favorites: ProfileListItem[];
  genres: { name: string; n: number }[];
  /** Серии по дням за последние 12 недель (YYYY-MM-DD → число). */
  activity: Record<string, number>;
  hours: number;
  activeDays: number;
}

export interface CommunityReport {
  id: number;
  type: 'comment' | 'message';
  reason: string;
  state: string;
  body: string;
  author: Author | null;
  anime: { url: string; title: string } | null;
  reports: number;
  createdAt: number;
  targetState: string;
}

// ---------- Видимость и вид списков в профиле ----------
export type ListsAudience = 'all' | 'auth' | 'mutual' | 'none';
export const LISTS_AUDIENCE_LABEL: Record<ListsAudience, string> = {
  all: 'Все, включая гостей',
  auth: 'Только зарегистрированные',
  mutual: 'Только взаимные подписки',
  none: 'Только я',
};
export type ListSort = 'updated' | 'title' | 'progress' | 'year';
export const LIST_SORT_LABEL: Record<ListSort, string> = { updated: 'По дате изменения', title: 'По названию', progress: 'По прогрессу', year: 'По году выхода' };
export type ListView = 'grid' | 'list';
export interface ListPrefs {
  /** Статусы, которые не видны другим (владелец видит всё). */
  hidden: Status[];
  sort: ListSort;
  view: ListView;
  /** Показывать блок «Любимое» (лучшие досмотренные, без оценок). */
  favorites: boolean;
}
/** Стандартные настройки: все списки открыты, свежие сверху, сеткой постеров, с блоком «Любимое». */
export const DEFAULT_LIST_PREFS: ListPrefs = { hidden: [], sort: 'updated', view: 'grid', favorites: true };
const STATUSES: Status[] = ['watching', 'planned', 'completed', 'paused', 'dropped'];
const SORTS: ListSort[] = ['updated', 'title', 'progress', 'year'];

/** Строгая проверка ввода; null — ошибка. */
export function validListPrefs(v: unknown): ListPrefs | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (!Array.isArray(r.hidden) || r.hidden.length > STATUSES.length || !r.hidden.every((x) => STATUSES.includes(x as Status))) return null;
  if (!SORTS.includes(r.sort as ListSort) || (r.view !== 'grid' && r.view !== 'list') || typeof r.favorites !== 'boolean') return null;
  return { hidden: [...new Set(r.hidden as Status[])], sort: r.sort as ListSort, view: r.view, favorites: r.favorites };
}

/** Мягкое чтение из базы: неизвестное заменяется стандартным. */
export function readListPrefs(raw: unknown): ListPrefs {
  let v: unknown = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { v = null; } }
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    hidden: Array.isArray(r.hidden) ? [...new Set(r.hidden.filter((x): x is Status => STATUSES.includes(x as Status)))] : [],
    sort: SORTS.includes(r.sort as ListSort) ? (r.sort as ListSort) : DEFAULT_LIST_PREFS.sort,
    view: r.view === 'list' ? 'list' : 'grid',
    favorites: typeof r.favorites === 'boolean' ? r.favorites : true,
  };
}
export const isAudience = (v: unknown): v is ListsAudience => v === 'all' || v === 'auth' || v === 'mutual' || v === 'none';
