// BACKEND-003: приватные пользовательские коллекции. Не связаны с топами и статусами трекера.
import type { Env } from '../env';
import type { Collection, CollectionItem, CollectionSummary } from '../../shared/platform';
import { COLLECTION_ITEM_LIMIT, COLLECTION_LIMIT } from '../../shared/platform';
import { HttpError, bad, notFound, now } from './http';

export const nameKey = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

export function cleanName(v: unknown): string {
  if (typeof v !== 'string') throw bad('Нужно название');
  const s = v.trim().replace(/\s+/g, ' ');
  if (!s || [...s].length > 60) throw bad('Название: от 1 до 60 символов');
  return s;
}
export function cleanNote(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') throw bad('Заметка должна быть текстом');
  const s = v.trim();
  if ([...s].length > 500) throw bad('Заметка: до 500 символов');
  return s;
}

/** Новый порядок должен быть точной перестановкой текущих тайтлов. */
export function validateOrder(raw: unknown, current: readonly number[]): number[] | null {
  if (!Array.isArray(raw) || raw.length !== current.length) return null;
  const have = new Set(current);
  const seen = new Set<number>();
  for (const v of raw) {
    if (typeof v !== 'number' || !have.has(v) || seen.has(v)) return null;
    seen.add(v);
  }
  return raw as number[];
}

interface Row { id: number; name: string; note: string; created_at: number; updated_at: number; is_public?: number }
interface ItemRow { anime_id: number; title: string; url: string; poster: string | null; position: number; added_at: number }

export async function ownCollection(env: Env, userId: number, id: unknown): Promise<Row> {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n < 1) throw notFound('Коллекция не найдена');
  const r = await env.DB.prepare('SELECT id, name, note, created_at, updated_at, is_public FROM collections WHERE id = ? AND user_id = ?').bind(n, userId).first<Row>();
  if (!r) throw notFound('Коллекция не найдена');
  return r;
}

const toItem = (r: ItemRow): CollectionItem => ({ animeId: r.anime_id, title: r.title, url: r.url, poster: r.poster, position: r.position, addedAt: r.added_at });

export async function loadCollection(env: Env, row: Row): Promise<Collection> {
  const items = (await env.DB.prepare('SELECT anime_id, title, url, poster, position, added_at FROM collection_items WHERE collection_id = ? ORDER BY position, added_at').bind(row.id).all<ItemRow>()).results;
  return { id: row.id, name: row.name, note: row.note, count: items.length, isPublic: !!row.is_public, createdAt: row.created_at, updatedAt: row.updated_at, items: items.map(toItem) };
}

/** onlyPublic — для чужого профиля: только открытые коллекции. */
export async function listCollections(env: Env, userId: number, onlyPublic = false): Promise<CollectionSummary[]> {
  const rows = (await env.DB.prepare(
    `SELECT c.id, c.name, c.note, c.created_at, c.updated_at, c.is_public, (SELECT COUNT(*) FROM collection_items i WHERE i.collection_id = c.id) AS count
     FROM collections c WHERE c.user_id = ? AND (? = 0 OR c.is_public = 1) ORDER BY c.updated_at DESC, c.id DESC`,
  ).bind(userId, onlyPublic ? 1 : 0).all<Row & { count: number }>()).results;
  if (!rows.length) return [];
  const posters = new Map<number, string[]>();
  const ids = rows.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const ps = (await env.DB.prepare(
      `SELECT collection_id, poster FROM collection_items WHERE collection_id IN (${chunk.map(() => '?').join(',')}) AND poster IS NOT NULL ORDER BY collection_id, position`,
    ).bind(...chunk).all<{ collection_id: number; poster: string }>()).results;
    for (const p of ps) {
      const list = posters.get(p.collection_id) ?? [];
      if (list.length < 4) list.push(p.poster);
      posters.set(p.collection_id, list);
    }
  }
  return rows.map((r) => ({ id: r.id, name: r.name, note: r.note, count: r.count, isPublic: !!r.is_public, posters: posters.get(r.id) ?? [], createdAt: r.created_at, updatedAt: r.updated_at }));
}

export async function createCollection(env: Env, userId: number, name: string, note: string) {
  const t = now();
  // Лимит и уникальность проверяются в одном запросе: параллельные создания не превысят лимит
  const r = await env.DB.prepare(
    `INSERT INTO collections (user_id, name, name_key, note, created_at, updated_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?5 WHERE (SELECT COUNT(*) FROM collections WHERE user_id = ?1) < ?6
     ON CONFLICT(user_id, name_key) DO NOTHING`,
  ).bind(userId, name, nameKey(name), note, t, COLLECTION_LIMIT).run();
  if (!r.meta.changes) {
    const dup = await env.DB.prepare('SELECT 1 FROM collections WHERE user_id = ? AND name_key = ?').bind(userId, nameKey(name)).first();
    if (dup) throw new HttpError(409, 'Коллекция с таким названием уже есть');
    throw bad(`Не больше ${COLLECTION_LIMIT} коллекций`);
  }
  return r.meta.last_row_id as number;
}

export async function renameCollection(env: Env, row: Row, userId: number, name: string | undefined, note: string | undefined) {
  if (name !== undefined && nameKey(name) !== nameKey(row.name)) {
    const dup = await env.DB.prepare('SELECT 1 FROM collections WHERE user_id = ? AND name_key = ? AND id <> ?').bind(userId, nameKey(name), row.id).first();
    if (dup) throw new HttpError(409, 'Коллекция с таким названием уже есть');
  }
  const r = await env.DB.prepare('UPDATE collections SET name = ?, name_key = ?, note = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .bind(name ?? row.name, nameKey(name ?? row.name), note ?? row.note, now(), row.id, userId).run().catch(() => null);
  if (!r) throw new HttpError(409, 'Коллекция с таким названием уже есть');
}

export async function addItem(env: Env, row: Row, card: { id: number; title: string; url: string; poster: string | null }) {
  const t = now();
  const r = await env.DB.prepare(
    `INSERT INTO collection_items (collection_id, anime_id, position, title, url, poster, added_at)
     SELECT ?1, ?2, COALESCE((SELECT MAX(position) + 1 FROM collection_items WHERE collection_id = ?1), 0), ?3, ?4, ?5, ?6
     WHERE (SELECT COUNT(*) FROM collection_items WHERE collection_id = ?1) < ?7
     ON CONFLICT(collection_id, anime_id) DO NOTHING`,
  ).bind(row.id, card.id, card.title, card.url, card.poster, t, COLLECTION_ITEM_LIMIT).run();
  if (!r.meta.changes) {
    const dup = await env.DB.prepare('SELECT 1 FROM collection_items WHERE collection_id = ? AND anime_id = ?').bind(row.id, card.id).first();
    if (dup) throw new HttpError(409, 'Тайтл уже в коллекции');
    throw bad(`Не больше ${COLLECTION_ITEM_LIMIT} тайтлов в коллекции`);
  }
  await env.DB.prepare('UPDATE collections SET updated_at = ? WHERE id = ?').bind(t, row.id).run();
}

export async function removeItem(env: Env, row: Row, animeId: number) {
  const r = await env.DB.prepare('DELETE FROM collection_items WHERE collection_id = ? AND anime_id = ?').bind(row.id, animeId).run();
  if (!r.meta.changes) throw notFound('Тайтла нет в коллекции');
  // Позиции без дыр: 0..n-1
  const left = (await env.DB.prepare('SELECT anime_id FROM collection_items WHERE collection_id = ? ORDER BY position, added_at').bind(row.id).all<{ anime_id: number }>()).results;
  await env.DB.batch([
    ...left.map((x, i) => env.DB.prepare('UPDATE collection_items SET position = ? WHERE collection_id = ? AND anime_id = ?').bind(i, row.id, x.anime_id)),
    env.DB.prepare('UPDATE collections SET updated_at = ? WHERE id = ?').bind(now(), row.id),
  ]);
}

export async function reorder(env: Env, row: Row, raw: unknown) {
  const current = (await env.DB.prepare('SELECT anime_id FROM collection_items WHERE collection_id = ? ORDER BY position, added_at').bind(row.id).all<{ anime_id: number }>()).results.map((r) => r.anime_id);
  const order = validateOrder(raw, current);
  if (!order) throw bad('Порядок должен содержать каждый тайтл коллекции ровно один раз');
  await env.DB.batch([
    ...order.map((id, i) => env.DB.prepare('UPDATE collection_items SET position = ? WHERE collection_id = ? AND anime_id = ?').bind(i, row.id, id)),
    env.DB.prepare('UPDATE collections SET updated_at = ? WHERE id = ?').bind(now(), row.id),
  ]);
}
