// Достижения: у каждого четыре ступени (бронза → серебро → золото → легенда).
// Считаются на сервере из трекера, истории и сообщества; здесь только описания и чистый расчёт.

export type AchievementId =
  | 'finisher' | 'episodes' | 'longrun' | 'movies' | 'genres' | 'classic' | 'critic' | 'owl'
  | 'streak' | 'binge' | 'skipper' | 'voice' | 'liked' | 'followers' | 'curator';

export type Tier = 0 | 1 | 2 | 3 | 4;
export const TIER_NAME: Record<Tier, string> = { 0: 'Не открыто', 1: 'Бронза', 2: 'Серебро', 3: 'Золото', 4: 'Легенда' };

export interface AchievementDef {
  id: AchievementId;
  title: string;
  /** Что нужно сделать; {n} — порог следующей ступени, {один|два|пять} — формы слова. */
  goal: string;
  steps: [number, number, number, number];
  group: 'watch' | 'taste' | 'habit' | 'people';
}

export const GROUP_LABEL: Record<AchievementDef['group'], string> = {
  watch: 'Просмотр', taste: 'Вкус', habit: 'Привычки', people: 'Сообщество',
};

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'finisher', title: 'Досматриватель', goal: 'Досмотреть {n} {тайтл|тайтла|тайтлов}', steps: [1, 10, 50, 150], group: 'watch' },
  { id: 'episodes', title: 'Марафон серий', goal: 'Посмотреть {n} {серию|серии|серий}', steps: [100, 500, 2000, 5000], group: 'watch' },
  { id: 'longrun', title: 'Долгий путь', goal: 'Досмотреть {n} {сериал|сериала|сериалов} от 100 серий', steps: [1, 3, 7, 15], group: 'watch' },
  { id: 'movies', title: 'Вечер кино', goal: 'Посмотреть {n} {полнометражный фильм|полнометражных фильма|полнометражных фильмов}', steps: [3, 10, 30, 75], group: 'watch' },
  { id: 'genres', title: 'Всеядный', goal: 'Досмотреть тайтлы {n} {жанра|разных жанров|разных жанров}', steps: [5, 10, 15, 20], group: 'taste' },
  { id: 'classic', title: 'Ретро', goal: 'Досмотреть {n} {тайтл|тайтла|тайтлов} до 2000 года', steps: [1, 5, 15, 40], group: 'taste' },
  { id: 'critic', title: 'Критик', goal: 'Оценить {n} {тайтл|тайтла|тайтлов}', steps: [10, 50, 150, 400], group: 'taste' },
  { id: 'owl', title: 'Ночная смена', goal: 'Отметить {n} {серию|серии|серий} с полуночи до 5 утра', steps: [5, 30, 100, 300], group: 'habit' },
  { id: 'streak', title: 'Ни дня без серии', goal: 'Смотреть {n} {день|дня|дней} подряд', steps: [3, 7, 30, 100], group: 'habit' },
  { id: 'binge', title: 'Запойный просмотр', goal: 'Посмотреть {n} {серию|серии|серий} за один день', steps: [6, 12, 24, 48], group: 'habit' },
  { id: 'skipper', title: 'Мимо филлеров', goal: 'Пропустить {n} {филлер|филлера|филлеров}', steps: [5, 30, 100, 300], group: 'habit' },
  { id: 'voice', title: 'Голос', goal: 'Оставить {n} {комментарий|комментария|комментариев}', steps: [1, 20, 100, 500], group: 'people' },
  { id: 'liked', title: 'Любимец публики', goal: 'Собрать {n} {лайк|лайка|лайков} на комментариях', steps: [5, 50, 250, 1000], group: 'people' },
  { id: 'followers', title: 'Свои люди', goal: 'Набрать {n} {подписчика|подписчиков|подписчиков}', steps: [3, 15, 50, 200], group: 'people' },
  { id: 'curator', title: 'Куратор', goal: 'Собрать {n} {коллекцию|коллекции|коллекций}', steps: [1, 3, 10, 25], group: 'people' },
];

export type AchievementMetrics = Record<AchievementId, number>;

export interface Achievement {
  id: AchievementId;
  title: string;
  group: AchievementDef['group'];
  tier: Tier;
  value: number;
  /** Порог следующей ступени; null, если взята легенда. */
  next: number | null;
  /** Порог текущей ступени (0 до первой). */
  prev: number;
  goal: string;
}

export interface AchievementSummary {
  items: Achievement[];
  /** Сколько достижений открыто хотя бы на бронзу. */
  unlocked: number;
  /** Сумма ступеней (максимум 4 × число достижений). */
  points: number;
}

function form(n: number, [one, few, many]: string[]) {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? few : many;
}
/** «{n} {тайтл|тайтла|тайтлов}» → «5 тайтлов». */
const goalText = (d: AchievementDef, n: number) => d.goal.replace('{n}', n.toLocaleString('ru-RU')).replace(/\{([^}]+)\}/, (_, f: string) => form(n, f.split('|')));

export function evaluate(metrics: Partial<AchievementMetrics>): AchievementSummary {
  const items = ACHIEVEMENTS.map((d): Achievement => {
    const raw = metrics[d.id];
    const value = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
    const tier = d.steps.filter((s) => value >= s).length as Tier;
    const steps: readonly number[] = d.steps;
    const next = tier < 4 ? steps[tier] : null;
    return { id: d.id, title: d.title, group: d.group, tier, value, next, prev: tier ? steps[tier - 1] : 0, goal: goalText(d, next ?? d.steps[3]) };
  });
  return { items, unlocked: items.filter((i) => i.tier > 0).length, points: items.reduce((n, i) => n + i.tier, 0) };
}

/** Самая длинная серия подряд идущих дней и максимум серий за день по списку (номер дня, серий). */
export function dayRuns(days: readonly { d: number; n: number }[]): { streak: number; binge: number } {
  let streak = 0, run = 0, prev = Number.NaN, binge = 0;
  for (const { d, n } of [...days].sort((a, b) => a.d - b.d)) {
    run = d === prev + 1 ? run + 1 : 1;
    prev = d;
    if (run > streak) streak = run;
    if (n > binge) binge = n;
  }
  return { streak, binge };
}
