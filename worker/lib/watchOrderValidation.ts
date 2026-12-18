import type { RecommendedWatchOrder, ViewingItem } from '../../shared/types';

/** Ответ ИИ не может добавлять тайтлы, дублировать или терять релизы. */
export function validateWatchOrder(value: unknown, available: ViewingItem[]): RecommendedWatchOrder | undefined {
  const ids = new Set(available.map(v => v.id));
  if (ids.size < 2 || !value || typeof value !== 'object') return;
  const items = (value as { items?: unknown }).items;
  if (!Array.isArray(items) || items.length !== ids.size) return;
  const seen = new Set<number>();
  const result: RecommendedWatchOrder['items'] = [];
  for (const item of items) {
    if (!item || !Number.isInteger(item.id) || !ids.has(item.id) || seen.has(item.id) ||
        typeof item.optional !== 'boolean' || typeof item.note !== 'string' || item.note.length > 180) return;
    seen.add(item.id);
    result.push({ id: item.id, optional: item.optional, note: item.note.trim() });
  }
  if (result.every(i => i.optional)) return;
  return { items: result };
}

