// Новости пользователей.
import type { Author } from './community';

export const NEWS_TITLE_MAX = 120;
export const NEWS_BODY_MAX = 5000;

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
}
export interface NewsPage { items: NewsPost[]; nextCursor: number | null }
