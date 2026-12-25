// Типы сообщества: комментарии, личные сообщения, уведомления, расширенный профиль.
import type { Status } from './types';

export type DmPolicy = 'all' | 'mutual' | 'none';
export const DM_POLICY_LABEL: Record<DmPolicy, string> = { all: 'Все с профилем', mutual: 'Только друзья', none: 'Никто' };

/** Кратко об авторе: то, что видно рядом с комментарием или в списке диалогов. */
export interface Author { handle: string; displayName: string; avatar: string | null; /** Значок создателя сайта — только у одного аккаунта. */ badge?: 'owner' }

export const COMMENT_MAX = 2000;
export const MESSAGE_MAX = 2000;
export const BIO_MAX = 300;
export const CHAT_MAX = 500;

/** Общий чат сообщества. */
export interface ChatMessage {
  id: number;
  author: Author | null;
  body: string;                 // пусто, если удалено
  state: 'visible' | 'deleted';
  createdAt: number;
  mine: boolean;
  reply: { id: number; name: string | null; text: string | null } | null;
}
/** Тайтл, который обсуждают: для списка «Обсуждения по аниме». */
export interface AnimeDiscussion {
  id: number; url: string; title: string; poster: string | null;
  comments: number; lastAt: number;
  last: { name: string | null; text: string | null } | null;
}

export type CommentReason = 'spam' | 'offensive' | 'spoiler' | 'other';
export const COMMENT_REASON_LABEL: Record<CommentReason, string> = { spam: 'Спам или реклама', offensive: 'Оскорбления', spoiler: 'Спойлер без пометки', other: 'Другое' };

export interface Comment {
  id: number;
  parentId: number | null;
  author: Author | null;        // null — профиль автора закрыт
  replyTo: Author | null;
  /** Ответ на ответ: какой именно комментарий цитируется (text null — удалён или спойлер). */
  quote?: { id: number; text: string | null; spoiler: boolean } | null;
  body: string;                 // пусто, если комментарий удалён или скрыт
  spoiler: boolean;
  state: 'visible' | 'deleted' | 'hidden';
  likes: number;
  liked: boolean;
  dislikes: number;
  disliked: boolean;
  replies: number;
  createdAt: number;
  editedAt: number | null;
  /** Номер серии, к которой относится обсуждение (у ответов — серия корня); null — общее обсуждение. */
  episode?: number | null;
  /** Момент серии в секундах, к которому относится комментарий (только у корня ветки с серией). */
  timecode?: number | null;
  mine: boolean;
  /** Только в ленте и в профиле: к какому тайтлу комментарий. */
  anime?: { id: number; url: string; title: string };
}
/** Куда ведёт обсуждение: у публикаций id отрицательный (−id публикации), у тайтлов — положительный. */
export const discussionHref = (a: { id?: number; url: string }) => (a.id !== undefined && a.id < 0 ? `/news/${-a.id}#comments` : `/anime/${a.url}#comments`);
export interface CommentThread extends Comment { latest: Comment[] }
export interface CommentPage { total: number; items: CommentThread[]; nextCursor: number | null; me: CommenterState; /** Серии, у которых есть обсуждение, и число веток. */ episodes?: { episode: number; count: number }[] }
/** Может ли текущий посетитель писать: гость, нет профиля, профиль закрыт или скрыт модератором. */
export type CommenterState = { state: 'guest' | 'no_profile' | 'disabled' | 'moderated' | 'ok'; author: Author | null; admin: boolean };

export interface DmThread {
  peer: Author;
  last: { body: string; mine: boolean; at: number; deleted: boolean; read?: boolean } | null; // read — собеседник прочитал моё сообщение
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
  peerRead?: number;            // до какого сообщения включительно дочитал собеседник
}

export type { Notice, NoticeKind as NotificationKind } from './notices';
export interface Counts { messages: number; notifications: number; requests?: number; lastNotice?: number; handle: string | null; avatar?: string | null }

export interface ProfileListItem { id: number; url: string; title: string; poster: string | null; episode: number; total: number | null; year?: number | null; next?: { at: number; episode: number } | null }
export type ProfileLists = Partial<Record<Status, ProfileListItem[]>> & { counts: Partial<Record<Status, number>>; favorites?: ProfileListItem[] };

export interface ProfileExtra {
  banner: string | null;
  /** Открытые ссылки на соцсети. */
  links: Partial<Record<LinkService, string>>;
  /** Ссылки, совпадающие с аккаунтом, привязанным к Nya (Telegram-бот, вход через Shikimori). */
  verified?: LinkService[];
  /** Значок создателя сайта. */
  badge?: 'owner' | null;
  /** Статус на сайте; null — владелец скрыл. */
  online: OnlineInfo | null;
  posts: number;
  collections: number;
  /** Вид списков, который выбрал владелец (посетитель может переключить у себя). */
  listPrefs: ListPrefs;
  /** Списки закрыты для этого посетителя. */
  listsHidden: boolean;
  bio: string;
  avatar: string | null;
  joinedAt: number | null;
  /** Число друзей (взаимных подписок). */
  friends: number;
  comments: number;
  lists: ProfileLists | null;
  canMessage: boolean;
  /** Обзор: только если владелец открыл статистику. */
  overview: ProfileOverview | null;
}

/** День активности: отмеченные серии (n), реально просмотренные минуты (min; отметка вручную их не добавляет) и тайтлы — только при открытых списках. yummy — часть дня перенесена из Yummy Anime. */
export interface ActivityDay { n: number; min: number; titles?: { title: string; n: number; min: number }[]; yummy?: true }

export interface ProfileOverview {
  /** Лучшие досмотренные (оценки не показываются); только при открытых списках. */
  favorites: ProfileListItem[];
  genres: { name: string; n: number }[];
  /** Активность по дням за год (YYYY-MM-DD → день); пустые дни не приходят. */
  activity: Record<string, ActivityDay>;
  hours: number;
  activeDays: number;
  timeByFormat: { name: string; hours: number }[];
  timeByStatus: Partial<Record<Status, number>>;
  /** Сколько оценок каждого балла 1…10 (без самих тайтлов). */
  scoreDist: number[];
}

export interface CommunityReport {
  id: number;
  type: 'comment' | 'message' | 'post';
  reason: string;
  state: string;
  body: string;
  author: Author | null;
  anime: { id?: number; url: string; title: string } | null;
  reports: number;
  createdAt: number;
  targetState: string;
}

// ---------- Видимость и вид списков в профиле ----------
export type ListsAudience = 'all' | 'auth' | 'mutual' | 'none';
export const LISTS_AUDIENCE_LABEL: Record<ListsAudience, string> = {
  all: 'Все, включая гостей',
  auth: 'Только зарегистрированные',
  mutual: 'Только друзья',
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

// ---------- Ссылки на соцсети ----------
export type LinkService = 'telegram' | 'vk' | 'discord' | 'shikimori' | 'mal' | 'pikuco';
/**
 * Pikuco: ссылка на профиль (только https на pikuco.ru / pikuco.com), ник или «ссылка ник» через пробел.
 * В адресе профиля Pikuco бывает номер вместо ника, поэтому ник для подписи можно указать отдельно.
 */
const PIKUCO_URL = /^https:\/\/(?:[a-z0-9-]+\.)*pikuco\.(?:ru|com)(?:\/[A-Za-z0-9_\-.~%@/]{0,100})?$/;
const PIKUCO_NICK = /^[\p{L}\p{N}_.-]{2,40}$/u;
/** Разобрать сохранённое значение Pikuco на ссылку и ник (любая часть может быть пустой). */
export function pikucoParts(v: string): { url: string; nick: string } {
  const [a = '', b = ''] = v.trim().split(/\s+/);
  // Начатая, ещё не дописанная ссылка тоже считается ссылкой, чтобы поле ввода не перескакивало
  return /^(?:ht|htt|https?|https?:.*)$/i.test(a) ? { url: a, nick: b } : { url: '', nick: a };
}
/** Собрать значение из ссылки и ника. */
export const pikucoValue = (url: string, nick: string) => [url.trim(), nick.trim().replace(/^@/, '')].filter(Boolean).join(' ');
const pikucoOk = (v: string) => {
  const parts = v.split(' ');
  if (parts.length === 2) return PIKUCO_URL.test(parts[0]) && PIKUCO_NICK.test(parts[1]);
  return parts.length === 1 && (PIKUCO_URL.test(v) || PIKUCO_NICK.test(v));
};
const pikucoName = (v: string) => {
  const { url, nick } = pikucoParts(v);
  if (nick) return nick;
  let last = url.split('/').slice(3).filter(Boolean).pop() ?? '';
  try { last = decodeURIComponent(last); } catch { /* оставить как есть */ }
  // Номер аккаунта или служебное слово ничего не говорят читателю — тогда просто «Pikuco»
  return !last || /^(?:id)?\d+$/i.test(last) || /^(?:u|user|users|profile|id)$/i.test(last) ? 'Pikuco' : last;
};
export const LINK_SERVICES: { id: LinkService; label: string; placeholder: string; re: { test(v: string): boolean }; max?: number; url: ((v: string) => string | null) | null; text?: (v: string) => string }[] = [
  { id: 'telegram', label: 'Telegram', placeholder: 'username', re: /^[A-Za-z0-9_]{5,32}$/, url: (v) => 'https://t.me/' + v },
  { id: 'vk', label: 'ВКонтакте', placeholder: 'id123 или имя', re: /^[A-Za-z0-9_.]{2,50}$/, url: (v) => 'https://vk.com/' + v },
  { id: 'discord', label: 'Discord', placeholder: 'username', re: /^[a-z0-9_.]{2,32}$/, url: null },
  { id: 'shikimori', label: 'Shikimori', placeholder: 'ник', re: /^[\p{L}\p{N}_ .-]{2,40}$/u, url: (v) => 'https://shikimori.one/' + encodeURIComponent(v) },
  { id: 'pikuco', label: 'Pikuco', placeholder: 'ссылка на профиль', re: { test: pikucoOk }, max: 170, url: (v) => { const u = pikucoParts(v).url; return PIKUCO_URL.test(u) ? u : null; }, text: pikucoName },
  { id: 'mal', label: 'MyAnimeList', placeholder: 'username', re: /^[A-Za-z0-9_-]{2,16}$/, url: (v) => 'https://myanimelist.net/profile/' + v },
];
export interface ProfileLinks { values: Partial<Record<LinkService, string>>; hidden: LinkService[] }
export const EMPTY_LINKS: ProfileLinks = { values: {}, hidden: [] };

/** Строгая проверка ввода; null — ошибка. Пустые значения удаляются. */
export function validLinks(v: unknown): ProfileLinks | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as { values?: Record<string, unknown>; hidden?: unknown };
  const out: ProfileLinks = { values: {}, hidden: [] };
  for (const s of LINK_SERVICES) {
    const raw = r.values?.[s.id];
    if (raw === undefined || raw === null || raw === '') continue;
    if (typeof raw !== 'string') return null;
    const val = s.id === 'pikuco' ? raw.trim().replace(/\s+/g, ' ') : raw.trim().replace(/^@/, '');
    if (!s.re.test(val)) return null;
    out.values[s.id] = val;
  }
  if (r.hidden !== undefined) {
    if (!Array.isArray(r.hidden) || !r.hidden.every((x) => LINK_SERVICES.some((s) => s.id === x))) return null;
    out.hidden = [...new Set(r.hidden as LinkService[])];
  }
  return out;
}
export function readLinks(raw: unknown): ProfileLinks {
  let v: unknown = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { v = null; } }
  return validLinks(v) ?? EMPTY_LINKS;
}
/** Публичная часть: без скрытых ссылок. */
export const publicLinks = (l: ProfileLinks) => Object.fromEntries(Object.entries(l.values).filter(([k]) => !l.hidden.includes(k as LinkService))) as Partial<Record<LinkService, string>>;

export interface OnlineInfo { online: boolean; lastSeen: number | null; streak: number; best: number }
