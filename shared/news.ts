// Публикации: новости пользователей, официальные новости модерации, рецензии и статьи по аниме.
import type { Author } from './community';

export const NEWS_TITLE_MAX = 120;
export const NEWS_BODY_MAX = 5000;
/** Статьи и рецензии могут быть длиннее новостей. */
export const LONG_BODY_MAX = 20000;
export const REVIEW_MIN = 200;
export const ARTICLE_MIN = 300;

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
  mine: boolean;
  createdAt: number;
  editedAt: number | null;
  kind: PostKind;
  /** Оценка автора рецензии, 1–10. */
  score: number | null;
  tag: OfficialTag | null;
  pinned: boolean;
}
export interface NewsPage { items: NewsPost[]; nextCursor: number | null }

export interface ReviewsPage extends NewsPage {
  /** Средняя оценка рецензий и их число. */
  summary: { reviews: number; articles: number; avg: number | null };
  /** Своя рецензия на этот тайтл, если есть. */
  mine: number | null;
}
