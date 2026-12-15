import type { AnimeFull, KodikPlayer, KodikTranslation } from '../../shared/types';
import type { Env } from '../env';

const DEFAULT_API = 'https://kodik-api.com';
const PLAYER_HOSTS = new Set(['kodikplayer.com', 'www.kodikplayer.com']);

type KodikResult = {
  id?: string;
  type?: string;
  title?: string;
  title_orig?: string;
  other_title?: string;
  year?: number;
  shikimori_id?: string | number;
  episodes_count?: number;
  last_episode?: number;
  translation?: { id?: string | number; title?: string; type?: string };
  link?: string;
};

type SearchResponse = {
  total?: number;
  results?: KodikResult[];
  error?: string;
};

type PlayerResponse = {
  found?: boolean;
  allowed?: number;
  link?: string;
  error?: string;
};

const apiBase = (env: Env) => (env.KODIK_API_BASE || DEFAULT_API).replace(/\/$/, '');

async function kodikFetch<T>(env: Env, path: string, params: Record<string, string>): Promise<T> {
  if (!env.KODIK_API_KEY) throw new Error('KODIK_NOT_CONFIGURED');
  const url = new URL(path, apiBase(env));
  url.searchParams.set('token', env.KODIK_API_KEY);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  const cache = (globalThis as any).caches?.default as Cache | undefined;
  const key = new Request(url.toString());
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return await hit.json() as T;
  }

  const res = await fetch(url.toString(), {
    headers: { accept: 'application/json', 'user-agent': 'nya-anime/1.0' },
  });
  let data: any = null;
  try { data = await res.json(); } catch { /* handled below */ }
  if (!res.ok) throw new Error(data?.error || `Kodik API ${res.status}`);
  if (data?.error) throw new Error(String(data.error));

  if (cache) {
    await cache.put(key, new Response(JSON.stringify(data), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=900' },
    }));
  }
  return data as T;
}

function normalizePlayerUrl(raw: string): string {
  const value = raw.startsWith('//') ? 'https:' + raw : raw;
  const url = new URL(value);
  if (url.protocol !== 'https:' || !PLAYER_HOSTS.has(url.hostname)) {
    throw new Error('KODIK_INVALID_PLAYER_URL');
  }
  return url.toString();
}

async function getPlayerById(env: Env, id: string, idType: 'shikimori' | 'id'): Promise<string | null> {
  const findParam = idType === 'shikimori' ? `shikimoriID=${encodeURIComponent(id)}` : `ID=${encodeURIComponent(id)}`;
  const apiParam = idType === 'shikimori' ? { shikimoriID: id } : { ID: id };
  const data = await kodikFetch<PlayerResponse>(env, '/get-player', {
    title: 'Player',
    hasPlayer: 'false',
    url: `https://kodikdb.com/find-player?${findParam}`,
    ...apiParam,
  });
  if (!data.found || !data.link || data.allowed === 0) return null;
  return normalizePlayerUrl(data.link);
}

function translationsFromResults(results: KodikResult[]): KodikTranslation[] {
  const seen = new Set<string>();
  const out: KodikTranslation[] = [];
  for (const item of results) {
    const id = item.translation?.id == null ? '' : String(item.translation.id);
    const title = String(item.translation?.title || '').trim();
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title,
      type: item.translation?.type || 'voice',
      episodes: Number.isFinite(item.episodes_count) ? Number(item.episodes_count) : null,
    });
  }
  return out;
}

async function searchByShikimori(env: Env, id: number): Promise<KodikResult[]> {
  const data = await kodikFetch<SearchResponse>(env, '/search', {
    shikimori_id: String(id),
    limit: '100',
    types: 'anime-serial,anime',
  });
  return Array.isArray(data.results) ? data.results : [];
}

async function searchByTitle(env: Env, anime: AnimeFull): Promise<KodikResult[]> {
  const data = await kodikFetch<SearchResponse>(env, '/search', {
    title: anime.title,
    limit: '100',
    types: 'anime-serial,anime',
    ...(anime.year ? { year: String(anime.year) } : {}),
  });
  return Array.isArray(data.results) ? data.results : [];
}

function pickResult(results: KodikResult[], anime: AnimeFull): KodikResult | null {
  const normalized = anime.title.trim().toLocaleLowerCase();
  const exact = results.find((x) => {
    const titles = [x.title, x.title_orig, x.other_title].filter(Boolean).map((v) => String(v).trim().toLocaleLowerCase());
    return titles.includes(normalized);
  });
  if (exact) return exact;
  return results[0] || null;
}

export async function getKodikPlayer(env: Env, anime: AnimeFull, episode: number): Promise<KodikPlayer> {
  if (!env.KODIK_API_KEY) throw new Error('KODIK_NOT_CONFIGURED');

  const requestedEpisode = Math.max(0, Math.min(10000, Math.trunc(episode)));
  let results: KodikResult[] = [];

  if (anime.shikimoriId) {
    results = await searchByShikimori(env, anime.shikimoriId).catch(() => []);
  }

  let playerUrl: string | null = null;
  let sourceId = anime.shikimoriId ? String(anime.shikimoriId) : '';

  if (anime.shikimoriId) {
    playerUrl = await getPlayerById(env, String(anime.shikimoriId), 'shikimori').catch(() => null);
  }

  if (!playerUrl) {
    if (!results.length) results = await searchByTitle(env, anime).catch(() => []);
    const picked = pickResult(results, anime);
    if (picked?.id) {
      playerUrl = await getPlayerById(env, String(picked.id), 'id').catch(() => null);
      sourceId = String(picked.id);
    }
  }

  if (!playerUrl) throw new Error('KODIK_NOT_FOUND');

  const url = new URL(playerUrl);
  const isMovie = anime.kindAlias === 'movie' || (anime.episodes?.count || anime.episodes?.aired || 0) <= 1;
  const actualEpisode = isMovie ? 0 : Math.max(1, requestedEpisode || 1);
  url.searchParams.set('season', '1');
  url.searchParams.set('episode', String(actualEpisode));
  url.searchParams.set('first_url', 'false');

  const total = Math.max(
    anime.episodes?.count || 0,
    anime.episodes?.aired || 0,
    ...results.map((x) => Number(x.episodes_count) || 0),
  ) || null;

  return {
    url: url.toString(),
    episode: actualEpisode,
    totalEpisodes: total,
    translations: translationsFromResults(results),
    sourceId,
  };
}
