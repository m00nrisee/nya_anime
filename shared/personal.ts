import type { AnimeCard } from './types';

export interface PersonalRecommendation { anime: AnimeCard; reason: string }
export interface RecommendationsResult { items: PersonalRecommendation[]; personalized: boolean }
export interface WrappedTitle { animeId: number; title: string | null; url: string | null; poster: string | null; score: number | null; episodes: number; minutes: number }
export interface WrappedResult {
  year: number;
  episodes: number;
  minutes: number;
  titles: number;
  completed: number;
  averageScore: number | null;
  activeDays: number;
  days: { day: string; episodes: number }[];
  months: { month: number; episodes: number; minutes: number }[];
  genres: { name: string; count: number }[];
  favorite: WrappedTitle | null;
  skippedFillers: number | null;
}
