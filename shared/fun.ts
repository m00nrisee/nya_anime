// Пакет «10 функций, которых нет у других»: общие типы и чистые расчёты.

// ---------- Капсула времени ----------
export const CAPSULE_MAX = 500;
export const CAPSULES_PER_TITLE = 5;
export interface Capsule { id: number; episode: number; createdAt: number; openedAt: number | null; body: string | null }
export interface CapsulePage { items: Capsule[]; canWrite: boolean; completed: boolean }

// ---------- Гонка по тайтлу ----------
/** Финиш — 90% времени всех серий, просмотренного в плеере после старта гонки. */
export const RACE_FINISH = 0.9;
export const RACES_OPEN_MAX = 5;
export type RaceState = 'pending' | 'active' | 'done' | 'declined' | 'cancelled';
export interface RaceSide { handle: string; displayName: string; avatar: string | null; sec: number; pct: number }
export interface Race {
  id: number; anime: { id: number; title: string; url: string; poster: string | null };
  state: RaceState; totalSec: number; createdAt: number; startedAt: number | null; finishedAt: number | null;
  me: RaceSide; rival: RaceSide; mine: 'host' | 'guest'; won: boolean | null;
}

/** Секунды, засчитанные в гонку: по каждой серии не больше её длительности (пересмотр не даёт фору). */
export function raceProgress(rows: readonly { episode: number; played: number; at: number }[], episodeSec: number, totalSec: number) {
  const per = new Map<number, number>();
  let sec = 0, reachedAt: number | null = null;
  for (const r of [...rows].sort((a, b) => a.at - b.at)) {
    const was = per.get(r.episode) ?? 0;
    const now = Math.min(episodeSec, was + Math.max(0, r.played));
    per.set(r.episode, now);
    sec += now - was;
    if (reachedAt === null && sec >= totalSec * RACE_FINISH) reachedAt = r.at;
  }
  return { sec: Math.min(sec, totalSec), pct: totalSec ? Math.min(1, sec / totalSec) : 0, reachedAt };
}

// ---------- Ставка на оценку ----------
export interface Bet { guess: number | null; score: number | null; locked: boolean }

// ---------- Кто ты как зритель ----------
export type ViewerType = 'mystery' | 'fan' | 'critic' | 'mainstream' | 'rebel' | 'connoisseur';
export const VIEWER_TYPES: Record<ViewerType, { title: string; text: string; emoji: string }> = {
  mystery: { title: 'Загадка', text: 'Оценок пока мало — поставь хотя бы пять, и станет ясно, какой ты зритель', emoji: '🔮' },
  fan: { title: 'Фанат', text: 'Ставишь оценки щедрее большинства: умеешь радоваться аниме', emoji: '💖' },
  critic: { title: 'Суровый критик', text: 'Оцениваешь строже большинства — тебя трудно впечатлить', emoji: '🧐' },
  mainstream: { title: 'Голос большинства', text: 'Твои оценки почти совпадают с общими — у тебя чутьё на хиты', emoji: '🎯' },
  rebel: { title: 'Бунтарь', text: 'Часто не согласен с общим мнением — у тебя свой взгляд', emoji: '⚡' },
  connoisseur: { title: 'Ценитель', text: 'Где-то выше общего мнения, где-то ниже — оцениваешь вдумчиво', emoji: '🍷' },
};
export interface ViewerProfile {
  type: ViewerType; rated: number; avgDiff: number; absDiff: number;
  /** Сильнее всего не согласен с общей оценкой. */
  disagree: { title: string; url: string; poster: string | null; score: number; site: number }[];
  bets: { total: number; exact: number; avgMiss: number | null; tendency: 'over' | 'under' | 'fair' | null };
}
export function viewerType(pairs: readonly { score: number; site: number }[]): { type: ViewerType; avgDiff: number; absDiff: number } {
  if (pairs.length < 5) return { type: 'mystery', avgDiff: 0, absDiff: 0 };
  const d = pairs.map((p) => p.score - p.site);
  const avgDiff = d.reduce((a, b) => a + b, 0) / d.length;
  const absDiff = d.reduce((a, b) => a + Math.abs(b), 0) / d.length;
  const r = (x: number) => Math.round(x * 100) / 100;
  const type: ViewerType = avgDiff >= 1 ? 'fan' : avgDiff <= -1 ? 'critic' : absDiff < 0.8 ? 'mainstream' : absDiff >= 1.6 ? 'rebel' : 'connoisseur';
  return { type, avgDiff: r(avgDiff), absDiff: r(absDiff) };
}

// ---------- Карта вкуса ----------
export interface TasteMap { axes: string[]; me: number[]; them: number[] | null; overlap: number | null; themName: string | null }
/** Доли жанров (0..1) у тайтлов «смотрю» и «просмотрено». */
export function genreShares(rows: readonly { genres: string | null }[]) {
  const n = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    let g: unknown = [];
    try { g = JSON.parse(r.genres || '[]'); } catch { g = []; }
    if (!Array.isArray(g) || !g.length) continue;
    total++;
    for (const x of g) if (typeof x === 'string') n.set(x, (n.get(x) ?? 0) + 1);
  }
  return { total, shares: new Map([...n].map(([k, v]) => [k, total ? v / total : 0])) };
}
/** Сходство двух распределений: 100% — одинаковые доли по всем осям. */
export function tasteOverlap(a: readonly number[], b: readonly number[]) {
  let num = 0, den = 0;
  for (let i = 0; i < a.length; i++) { num += Math.min(a[i], b[i]); den += Math.max(a[i], b[i]); }
  return den ? Math.round((num / den) * 100) : 0;
}

// ---------- Аниме-паспорт ----------
export interface Passport {
  total: number;
  studios: { name: string; count: number }[];
  decades: { decade: number; count: number }[];
  formats: { kind: string; count: number }[];
  /** Сколько просмотренных тайтлов ещё без данных о студии (догружаются постепенно). */
  pending: number;
}

// ---------- Любимый персонаж и персонаж недели ----------
export interface CharPick { charId: number; name: string; image: string }
export interface FavCharsPage { top: (CharPick & { votes: number })[]; mine: number | null; total: number }
export interface FavCharItem extends CharPick { anime: { title: string; url: string } }
export interface CharWeekItem extends CharPick { votes: number; anime: { id: number; title: string; url: string } }
export interface CharWeekPage { week: number; endsAt: number; top: CharWeekItem[]; mine: { animeId: number; charId: number } | null; winners: (CharWeekItem & { week: number })[]; total: number }
const WEEK = 604800;
/** Неделя голосования: с понедельника 00:00 по Москве. */
export const weekOf = (t: number) => Math.floor((t + 3 * 3600 + 3 * 86400) / WEEK);
export const weekEnds = (w: number) => (w + 1) * WEEK - 3 * 86400 - 3 * 3600;

// ---------- Кладбище дропов ----------
export const EPITAPH_MAX = 120;
export interface Grave { id: number; title: string; url: string; poster: string | null; episode: number; total: number | null; epitaph: string | null; reason: string | null; at: number }

// ---------- Секретные достижения ----------
export type SecretId = 'midnight' | 'studio_fan' | 'phoenix' | 'oracle' | 'capsule' | 'racer' | 'antique' | 'harsh' | 'poet';
export const SECRETS: { id: SecretId; title: string; text: string; emoji: string }[] = [
  { id: 'midnight', title: 'Ровно в полночь', text: 'Отметил серию между 00:00 и 00:05', emoji: '🕛' },
  { id: 'studio_fan', title: 'Верность студии', text: 'Досмотрел пять тайтлов одной студии', emoji: '🏯' },
  { id: 'phoenix', title: 'Из пепла', text: 'Досмотрел тайтл, который когда-то бросил', emoji: '🔥' },
  { id: 'oracle', title: 'Оракул', text: 'Три раза угадал свою оценку в ставке', emoji: '🔮' },
  { id: 'capsule', title: 'Привет из прошлого', text: 'Открыл капсулу времени', emoji: '💌' },
  { id: 'racer', title: 'Первым на финише', text: 'Выиграл гонку у друга', emoji: '🏁' },
  { id: 'antique', title: 'Археолог', text: 'Досмотрел тайтл старше 1980 года', emoji: '🏺' },
  { id: 'harsh', title: 'Против течения', text: 'Поставил 1–3 тайтлу с общей оценкой 8+', emoji: '🌊' },
  { id: 'poet', title: 'Поэт кладбища', text: 'Написал пять эпитафий брошенным тайтлам', emoji: '🪦' },
];
export interface SecretState { id: SecretId; title: string; text: string; emoji: string; unlocked: boolean }
export interface SecretsPage { items: SecretState[]; unlocked: number; total: number }

// ---------- Поздравление с достижением ----------
export interface FreshAchievement { id: number; title: string; tier: number; achId: string; secret: boolean; emoji?: string; text?: string }
