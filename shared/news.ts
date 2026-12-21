// Публикации: новости пользователей, официальные новости модерации, рецензии и статьи по аниме.
import type { Author } from './community';

export const NEWS_TITLE_MAX = 120;
export const NEWS_BODY_MAX = 5000;
/** Статьи и рецензии могут быть длиннее новостей. */
export const LONG_BODY_MAX = 20000;
export const REVIEW_MIN = 40;
export const ARTICLE_MIN = 80;

/** Картинки публикаций: обложка и вставки в тексте отдельной строкой «[img:ключ]». */
export const POST_IMAGE_PATH = '/api/post-images/';
export const POST_IMAGE_MAX_BYTES = 600 * 1024;
export const POST_IMAGE_MAX_SIDE = 2400;
/** Сколько картинок можно вставить в один текст. */
export const POST_IMAGES_MAX = 10;
export const IMG_TOKEN_RE = /\[img:([0-9a-f]{32})\]/g;
export const imgToken = (key: string) => `[img:${key}]`;
export const imgUrl = (key: string) => POST_IMAGE_PATH + key;
/** Ключи картинок из текста, по порядку и без повторов. */
export const imageKeys = (body: string) => [...new Set([...body.matchAll(IMG_TOKEN_RE)].map((m) => m[1]))];
/** Текст без вставок картинок — для превью в ленте и уведомлений. */
export const stripImages = (body: string) => body.replace(IMG_TOKEN_RE, '').replace(/\n{3,}/g, '\n\n').trim();

export type PostKind = 'news' | 'official' | 'review' | 'article';
export const POST_KINDS: PostKind[] = ['news', 'official', 'review', 'article'];
export const KIND_LABEL: Record<PostKind, string> = { news: 'Новость', official: 'Официально', review: 'Рецензия', article: 'Статья' };
/** Метки официальных новостей. */
export const OFFICIAL_TAGS = { feature: 'Новая функция', update: 'Обновление', event: 'Событие', rules: 'Правила', fix: 'Исправление' } as const;
export type OfficialTag = keyof typeof OFFICIAL_TAGS;
export const bodyMax = (k: PostKind) => (k === 'review' || k === 'article' || k === 'official' ? LONG_BODY_MAX : NEWS_BODY_MAX);

export interface NewsPost {
  id: number;
  title: string;
  body: string;
  /** В ленте текст обрезан — полный на странице новости. */
  truncated: boolean;
  author: Author;
  anime: { id: number; url: string; title: string; poster: string | null } | null;
  likes: number;
  liked: boolean;
  /** Дизлайки — только у публикаций пользователей; у официальных отметок нет. */
  dislikes: number;
  disliked: boolean;
  /** Сколько комментариев в обсуждении публикации. */
  comments: number;
  mine: boolean;
  createdAt: number;
  editedAt: number | null;
  kind: PostKind;
  /** Оценка автора рецензии, 1–10. */
  score: number | null;
  tag: OfficialTag | null;
  pinned: boolean;
  /** Адрес обложки; если автор её не выбрал — первая картинка из текста. */
  cover: string | null;
  /** Обложку выбрал автор (а не взята первая картинка текста). */
  ownCover: boolean;
}
export interface NewsPage { items: NewsPost[]; nextCursor: number | null }

export interface ReviewsPage extends NewsPage {
  /** Средняя оценка рецензий и их число. */
  summary: { reviews: number; articles: number; avg: number | null };
  /** Своя рецензия на этот тайтл, если есть. */
  mine: number | null;
}
