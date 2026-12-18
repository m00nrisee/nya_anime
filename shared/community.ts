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
export interface Counts { messages: number; notifications: number; handle: string | null }

export interface ProfileListItem { id: number; url: string; title: string; poster: string | null; episode: number; total: number | null }
export type ProfileLists = Partial<Record<Status, ProfileListItem[]>> & { counts: Partial<Record<Status, number>> };

export interface ProfileExtra {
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
