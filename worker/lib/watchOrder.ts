import type { AnimeFull, RecommendedWatchOrder } from '../../shared/types';
import type { Env } from '../env';
import { askAI } from './ai';
import { validateWatchOrder } from './watchOrderValidation';

export async function suggestWatchOrder(env: Env, anime: AnimeFull): Promise<RecommendedWatchOrder | undefined> {
  const items = [...new Map(anime.viewingOrder.map(v => [v.id, v])).values()];
  if (items.length < 2 || items.length > 60) return;
  const system = 'Ты составляешь рекомендуемый порядок первого просмотра аниме, а не сортировку по году. Используй только переданные ID. Основная история должна идти в понятной последовательности (учти приквелы, альтернативные экранизации, OVA и фильмы). Отметь optional=true для необязательных спин-оффов, пересказов, альтернативных версий. Если фильм смотрят после конкретной серии сезона, укажи это в note. Не придумывай номер серии, если не уверен. Краткие русские примечания без спойлеров. Если не знаешь правильный порядок, верни пустой массив items. Верни только JSON: {"items":[{"id":123,"optional":false,"note":"коротко"}]}. Каждый входной ID ровно один раз.';
  const input = JSON.stringify(items.map(({id, title, year, kind, note}) => ({id, title, year, kind, note})));
  try {
    const raw = await askAI(env, system, input);
    const json = raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '');
    return validateWatchOrder(JSON.parse(json), items);
  } catch {
    return undefined;
  }
}
