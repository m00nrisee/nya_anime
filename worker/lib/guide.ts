// Автоматические гайды по просмотру.
// Порядок — из viewing_order Yummy. Филлеры и названия серий — из Jikan (MyAnimeList).
// Арки — из архива владельца, иначе ИИ делит по названиям серий (с пометкой «может быть неточно»).
import type { Env } from '../env';
import type { AnimeFull, Arc, Guide } from '../../shared/types';
import { now } from './http';
import { askAI } from './ai';
import archive from '../data/guides.json';

interface JikanEp {
  mal_id: number;
  title: string | null;
  filler: boolean;
  recap: boolean;
}

async function jikanEpisodes(malId: number, max = 1200): Promise<JikanEp[]> {
  const out: JikanEp[] = [];
  const deadline = Date.now() + 15000; // не держим страницу дольше 15 секунд
  let retries = 0;
  for (let page = 1; page <= 15 && out.length < max && Date.now() < deadline; page++) {
    const res = await fetch(`https://api.jikan.moe/v4/anime/${malId}/episodes?page=${page}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (res.status === 429 && retries++ < 4) {
      await new Promise((r) => setTimeout(r, 1200));
      page--;
      continue;
    }
    if (!res.ok) break;
    const j: any = await res.json();
    out.push(...(j.data || []));
    if (!j.pagination?.has_next_page) break;
    await new Promise((r) => setTimeout(r, 400)); // Jikan: не больше 3 запросов в секунду
  }
  return out;
}

async function aiArcs(env: Env, a: AnimeFull, eps: JikanEp[], totalEps: number): Promise<Arc[]> {
  const titles = eps.filter((e) => e.title).map((e) => `${e.mal_id}. ${e.title}`).join('\n');
  if (!titles) return aiArcsFromKnowledge(env, a, totalEps);
  const sys =
    'Ты делишь аниме-сериал на сюжетные арки по названиям серий. Ответь ТОЛЬКО JSON-массивом: ' +
    '[{"name": "название арки по-русски", "from": номер первой серии, "to": номер последней}]. ' +
    'Арки идут подряд без пропусков и покрывают все серии. Обычно 3–12 арок. Не выдумывай события, которых нет в названиях.';
  const text = await askAI(env, sys, `Аниме: ${a.title} (${a.otherTitles.slice(0, 2).join(', ')})\nСерии:\n${titles}`);
  const s = text.indexOf('[');
  const arr = JSON.parse(text.slice(s, text.lastIndexOf(']') + 1)) as Arc[];
  return cleanArcs(arr, eps.length);
}

/** Названий серий нет (MyAnimeList недоступен) — просим ИИ вспомнить арки известного тайтла. */
async function aiArcsFromKnowledge(env: Env, a: AnimeFull, total: number): Promise<Arc[]> {
  if (!total) return [];
  const sys =
    'Ты знаешь сюжетные арки популярных аниме. Ответь ТОЛЬКО JSON-массивом: ' +
    '[{"name": "название арки по-русски", "from": номер первой серии, "to": номер последней}]. ' +
    `Арки идут подряд без пропусков и покрывают серии с 1 по ${total}. Если не знаешь этот сериал точно, ответь [].`;
  const text = await askAI(env, sys, `Аниме: ${a.title} (${a.otherTitles.slice(0, 3).join(', ')}), ${a.year ?? ''}, ${total} серий.`);
  const s = text.indexOf('[');
  if (s < 0) return [];
  const arr = JSON.parse(text.slice(s, text.lastIndexOf(']') + 1)) as Arc[];
  const clean = cleanArcs(arr, total);
  return clean.length && clean.at(-1)!.to === total && clean.length >= 2 ? clean : [];
}

function cleanArcs(arr: Arc[], total: number): Arc[] {
  const clean = arr
    .map((x) => ({ name: String(x.name).slice(0, 60), from: Math.max(1, +x.from | 0), to: Math.min(total, +x.to | 0) }))
    .filter((x) => x.to >= x.from)
    .sort((x, y) => x.from - y.from);
  // Проверка: арки должны начинаться с 1 и идти подряд
  if (!clean.length || clean[0].from !== 1) return [];
  for (let i = 1; i < clean.length; i++) if (clean[i].from !== clean[i - 1].to + 1) return [];
  return clean;
}

/** Гайд без арок и филлеров, собранный не до конца, пересобираем: через 6 часов или когда открыл вошедший. */
const STALE = 6 * 3600;

export async function getGuide(env: Env, a: AnimeFull, opts: { rebuild?: boolean; useAi?: boolean } = {}): Promise<Guide> {
  if (!opts.rebuild) {
    const row = await env.DB.prepare('SELECT data FROM guides WHERE anime_id = ?').bind(a.id).first<{ data: string }>();
    if (row) {
      const g = JSON.parse(row.data) as Guide & { incomplete?: boolean; aiPending?: boolean };
      const stale = (g.incomplete && now() - g.updatedAt > STALE) || (g.aiPending && opts.useAi);
      if (!stale) {
        // Порядок просмотра и число серий берём свежими: выходят новые сезоны
        g.order = orderFrom(a, g.order);
        g.total = a.episodes?.count || g.total;
        Object.assign(g, { animeId: a.id, title: a.title, url: a.url, poster: a.poster });
        return g;
      }
    }
  }
  const arch = (archive as Record<string, any>)[String(a.id)];
  const g: Guide & { incomplete?: boolean; aiPending?: boolean } = {
    animeId: a.id,
    title: a.title,
    url: a.url,
    poster: a.poster,
    total: a.episodes?.count || a.episodes?.aired || null,
    arcs: arch?.arcs ? [...arch.arcs] : [],
    fillers: arch?.fillers ? [...arch.fillers] : [],
    order: orderFrom(a, []),
    notes: arch?.notes ? [...arch.notes] : [],
    source: arch ? 'archive' : 'auto',
    arcsApprox: false,
    updatedAt: now(),
  };
  if (arch?.order?.length && g.order.length <= 1) g.order = arch.order.map((t: string) => ({ title: t }));

  const n = g.total || 0;
  const series = a.kindAlias !== 'movie' && n > 1;
  const wantArcs = series && n >= 24 && !g.arcs.length;
  let eps: JikanEp[] = [];
  // Филлеры и названия серий из MyAnimeList
  if (series && a.malId && n > 12 && (!g.fillers.length || wantArcs)) {
    try {
      eps = await jikanEpisodes(a.malId);
    } catch {
      eps = [];
    }
    if (!eps.length) g.incomplete = true; // MyAnimeList не ответил — попробуем позже
    if (!g.fillers.length) {
      g.fillers = eps.filter((e) => e.filler || e.recap).map((e) => ({ ep: e.mal_id, kind: e.recap ? ('recap' as const) : ('filler' as const) }));
    }
  }
  if (wantArcs) {
    if (opts.useAi) {
      g.arcs = await aiArcs(env, a, eps, n).catch(() => []);
      if (g.arcs.length) {
        g.arcsApprox = true;
        g.source = 'ai';
      } else g.incomplete = true;
    } else g.aiPending = true; // открыл гость — арки соберём, когда зайдёт вошедший
  }
  if (g.fillers.length) {
    const fl = compress(g.fillers.filter((f) => f.kind === 'filler').map((f) => f.ep));
    const rc = compress(g.fillers.filter((f) => f.kind === 'recap').map((f) => f.ep));
    if (fl && !g.notes.some((x) => x.startsWith('Филлеры'))) g.notes.push(`Филлеры, можно пропустить: ${fl}.`);
    if (rc && !g.notes.some((x) => x.startsWith('Пересказы'))) g.notes.push(`Пересказы, можно пропустить: ${rc}.`);
  }
  await env.DB.prepare('INSERT OR REPLACE INTO guides (anime_id, data, source, updated_at) VALUES (?, ?, ?, ?)')
    .bind(a.id, JSON.stringify(g), g.source, g.updatedAt)
    .run();
  return g;
}

function orderFrom(a: AnimeFull, fallback: Guide['order']): Guide['order'] {
  if (a.viewingOrder.length > 1)
    return a.viewingOrder.map((v) => ({ title: v.title, id: v.id, url: v.url, poster: v.poster, note: [v.kind, v.year].filter(Boolean).join(' · ') + (v.note ? ` · ${v.note}` : ''), current: v.current }));
  return fallback;
}

/** [1,2,3,7,9,10] → «1–3, 7, 9–10» */
export function compress(nums: number[]) {
  const s = [...new Set(nums)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    parts.push(i === j ? `${s[i]}` : `${s[i]}–${s[j]}`);
    i = j;
  }
  return parts.join(', ');
}

/** Ручная правка арок (админ или владелец гайда). */
export async function saveArcs(env: Env, animeId: number, arcs: Arc[]) {
  const row = await env.DB.prepare('SELECT data FROM guides WHERE anime_id = ?').bind(animeId).first<{ data: string }>();
  if (!row) return null;
  const g = JSON.parse(row.data) as Guide;
  g.arcs = arcs.map((x) => ({ name: String(x.name).slice(0, 60), from: +x.from | 0, to: +x.to | 0, note: x.note ? String(x.note).slice(0, 80) : undefined }));
  g.arcsApprox = false;
  g.source = 'manual';
  g.updatedAt = now();
  await env.DB.prepare('UPDATE guides SET data = ?, source = ?, updated_at = ? WHERE anime_id = ?').bind(JSON.stringify(g), g.source, g.updatedAt, animeId).run();
  return g;
}
