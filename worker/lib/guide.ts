// Автоматические гайды по просмотру.
// Порядок — из viewing_order Yummy. Филлеры и названия серий — из Jikan (MyAnimeList).
// Арки — из архива владельца, иначе ИИ делит по названиям серий (с пометкой «может быть неточно»).
import type { Env } from '../env';
import type { AnimeFull, Arc, Guide } from '../../shared/types';
import { now, HttpError } from './http';
import { randomToken } from './auth';
import { askAI } from './ai';
import { fallbackFillers, FILLER_CREDIT } from './fillerlists';
import { suggestWatchOrder } from './watchOrder';
import { validateWatchOrder } from './watchOrderValidation';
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
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const res = await fetch(`https://api.jikan.moe/v4/anime/${malId}/episodes?page=${page}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(Math.min(8000, remaining)) }).catch(() => null);
    if (!res) break;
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
  return cleanArcs(arr, totalEps);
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

export function cleanArcs(arr: unknown, total: number): Arc[] {
  if (!Array.isArray(arr) || !Number.isSafeInteger(total) || total < 1) return [];
  if (!arr.length || arr.some((x) => !x || typeof x.name !== 'string' || !x.name.trim() ||
    !Number.isSafeInteger(x.from) || !Number.isSafeInteger(x.to) ||
    x.from < 1 || x.to < x.from || x.to > total)) return [];
  const clean = arr.map((x) => ({ name: x.name.trim().slice(0, 60), from: x.from, to: x.to }))
    .sort((x, y) => x.from - y.from);
  if (clean[0].from !== 1 || clean.at(-1)!.to !== total) return [];
  for (let i = 1; i < clean.length; i++) if (clean[i].from !== clean[i - 1].to + 1) return [];
  return clean;
}

/** Гайд без арок и филлеров, собранный не до конца, пересобираем: через 6 часов или когда открыл вошедший. */
const STALE = 6 * 3600;

export async function getGuide(env: Env, a: AnimeFull, opts: { rebuild?: boolean; useAi?: boolean; reserveAi?: () => Promise<boolean> } = {}): Promise<Guide> {
  let previous: Guide | undefined;
  {
    const row = await env.DB.prepare('SELECT data FROM guides WHERE anime_id = ?').bind(a.id).first<{ data: string }>();
    if (row) {
      const g = JSON.parse(row.data) as Guide;
      previous = g;
      const stale = (g.incomplete && now() - g.updatedAt > STALE) || (g.aiPending && opts.useAi);
      if (!opts.rebuild && !stale) {
        // Порядок просмотра и число серий берём свежими: выходят новые сезоны
        refreshWatchOrder(a, g);
        await hydrateRecommendedOrder(env, a, g);
        g.total = a.episodes?.count || g.total;
        Object.assign(g, { animeId: a.id, title: a.title, url: a.url, poster: a.poster });
        return g;
      }
    }
  }
  const token = randomToken();
  const t = now();
  const lease = await env.DB.prepare(
    'INSERT INTO guide_locks (anime_id, token, expires_at) VALUES (?, ?, ?) ' +
    'ON CONFLICT(anime_id) DO UPDATE SET token = excluded.token, expires_at = excluded.expires_at WHERE expires_at <= ?'
  ).bind(a.id, token, t + 300, t).run();
  if (!lease.meta.changes) {
    if (previous) { refreshWatchOrder(a, previous); await hydrateRecommendedOrder(env, a, previous); return previous; }
    throw new HttpError(409, 'Гайд уже собирается. Попробуй немного позже.');
  }
  try {
    // Повторная проверка после получения блокировки.
    const latest = await env.DB.prepare('SELECT data FROM guides WHERE anime_id = ?').bind(a.id).first<{ data: string }>();
    if (latest) {
      const fresh = JSON.parse(latest.data) as Guide;
      if (!opts.rebuild && (!fresh.incomplete || now() - fresh.updatedAt <= STALE) && !(fresh.aiPending && opts.useAi)) {
        refreshWatchOrder(a, fresh);
        await hydrateRecommendedOrder(env, a, fresh);
        return fresh;
      }
      previous = fresh;
    }
    return await generateGuide(env, a, opts, previous, token);
  } finally {
    await env.DB.prepare('DELETE FROM guide_locks WHERE anime_id = ? AND token = ?').bind(a.id, token).run().catch(() => console.warn('Guide lease release failed'));
  }
}

async function generateGuide(env: Env, a: AnimeFull, opts: { rebuild?: boolean; useAi?: boolean; reserveAi?: () => Promise<boolean> }, previous: Guide | undefined, token: string): Promise<Guide> {
  const arch = (archive as Record<string, any>)[String(a.id)];
  const g: Guide = {
    animeId: a.id,
    title: a.title,
    url: a.url,
    poster: a.poster,
    total: a.episodes?.count || a.episodes?.aired || null,
    arcs: previous?.source === 'manual' ? [...previous.arcs] : arch?.arcs ? [...arch.arcs] : [],
    fillers: arch?.fillers ? [...arch.fillers] : [],
    order: orderFrom(a, []),
    notes: arch?.notes ? [...arch.notes] : [],
    source: previous?.source === 'manual' ? 'manual' : arch ? 'archive' : 'auto',
    arcsApprox: false,
    updatedAt: now(),
  };
  if (arch?.order?.length && g.order.length <= 1) g.order = arch.order.map((t: string) => ({ title: t }));
  g.recommendedOrder = previous?.recommendedOrder;
  refreshWatchOrder(a, g);
  await hydrateRecommendedOrder(env, a, g);

  const n = g.total || 0;
  const series = a.kindAlias !== 'movie' && n > 1;
  // При догрузке только филлеров сохраняем уже валидные арки.
  if (!g.arcs.length && previous?.missing?.length === 1 && previous.missing[0] === 'fillers' && previous.arcsApprox) {
    const cached = cleanArcs(previous.arcs, n);
    if (cached.length) {
      g.arcs = cached;
      g.arcsApprox = true;
      g.source = previous.source;
    }
  }
  const wantArcs = series && n >= 24 && !g.arcs.length;
  const missing: NonNullable<Guide['missing']> = [];
  const expectedEpisodes = Math.min(n, a.episodes?.aired || n);
  let eps: JikanEp[] = [];
  const wantFillers = series && n > 12 && !Array.isArray(arch?.fillers);
  if (series && a.malId && n > 12 && (wantFillers || wantArcs)) {
    try {
      eps = await jikanEpisodes(a.malId, Math.min(expectedEpisodes, 1200));
    } catch {
      // Не превращаем ошибку источника в подтверждение отсутствия филлеров.
    }
  }
  if (wantFillers) {
    const ids = new Set(eps.map((e) => e.mal_id));
    const complete = expectedEpisodes > 0 && Array.from({ length: expectedEpisodes }, (_, i) => i + 1).every((id) => ids.has(id));
    const known = [...(previous?.fillers || []), ...eps.filter((e) => e.filler || e.recap)
      .map((e) => ({ ep: e.mal_id, kind: e.recap ? ('recap' as const) : ('filler' as const) }))];
    const current = eps.filter((e) => e.filler || e.recap)
      .map((e) => ({ ep: e.mal_id, kind: e.recap ? ('recap' as const) : ('filler' as const) }));
    g.fillers = [...new Map((complete ? current : known).map((f) => [f.ep, f])).values()]
      .filter((f) => f.ep >= 1 && f.ep <= n).sort((x, y) => x.ep - y.ep);
    if (!complete) {
      const fallback = await fallbackFillers(a.id, a.malId, n);
      if (fallback !== null) {
        g.fillers = fallback;
        g.notes.push(FILLER_CREDIT);
      } else {
        missing.push('fillers');
        // Сохраняем атрибуцию, если предыдущий частичный результат её содержал.
        if (previous?.notes?.includes(FILLER_CREDIT)) g.notes.push(FILLER_CREDIT);
      }
    }
  }
  if (wantArcs) {
    if (opts.useAi && (!opts.reserveAi || await opts.reserveAi())) {
      const allTitles = new Set(eps.filter((e) => e.title).map((e) => e.mal_id));
      const completeTitles = n <= 1200 && Array.from({ length: n }, (_, i) => i + 1).every((id) => allTitles.has(id));
      g.arcs = await aiArcs(env, a, completeTitles ? eps : [], n).catch(() => []);
      if (!g.arcs.length && previous?.arcsApprox) g.arcs = cleanArcs(previous.arcs, n);
      if (g.arcs.length) {
        g.arcsApprox = true;
        g.source = 'ai';
      } else missing.push('arcs');
    } else {
      const cached = previous?.arcsApprox ? cleanArcs(previous.arcs, n) : [];
      if (cached.length) {
        g.arcs = cached;
        g.arcsApprox = true;
        g.source = 'ai';
      } else {
        g.aiPending = !opts.useAi;
        missing.push('arcs');
      }
    }
  }
  // При первой сборке или явной админской пересборке; обычные чтения
  // не расходуют квоту. Сохраняем прежний валидный результат при сбое.
  if ((opts.rebuild || (!previous && !g.recommendedOrder)) && opts.useAi && a.viewingOrder.length > 1 && a.viewingOrder.length <= 60 &&
      (!opts.reserveAi || await opts.reserveAi())) {
    const recommended = await suggestWatchOrder(env, a);
    if (recommended) g.recommendedOrder = recommended;
  }
  if (missing.length) {
    g.missing = missing;
    g.incomplete = true;
    g.retryAfter = g.updatedAt + STALE;
  }
  if (g.fillers.length) {
    const fl = compress(g.fillers.filter((f) => f.kind === 'filler').map((f) => f.ep));
    const rc = compress(g.fillers.filter((f) => f.kind === 'recap').map((f) => f.ep));
    if (fl && !g.notes.some((x) => x.startsWith('Филлеры'))) g.notes.push(`Филлеры, можно пропустить: ${fl}.`);
    if (rc && !g.notes.some((x) => x.startsWith('Пересказы'))) g.notes.push(`Пересказы, можно пропустить: ${rc}.`);
  }
  const saved = await env.DB.prepare('INSERT OR REPLACE INTO guides (anime_id, data, source, updated_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM guide_locks WHERE anime_id = ? AND token = ? AND expires_at > ?)')
    .bind(a.id, JSON.stringify(g), g.source, g.updatedAt, a.id, token, now())
    .run();
  if (!saved.meta.changes) throw new HttpError(409, 'Время сборки гайда истекло. Попробуй ещё раз.');
  return g;
}

function refreshWatchOrder(a: AnimeFull, g: Guide) {
  g.order = orderFrom(a, g.order);
  g.recommendedOrder = validateWatchOrder(g.recommendedOrder, a.viewingOrder);
  // Архивные инструкции применимы и на других страницах той же франшизы.
  const ids = [a.id, ...a.viewingOrder.map(v => v.id)];
  const records = archive as Record<string, { order?: string[] }>;
  g.orderAdvice = ids.map(id => records[String(id)]?.order).find(order => order?.length);
}

/** Повторно используем порядок на других страницах той же франшизы.
 * Список ID обязан в точности совпадать; при обновлении франшизы результат не показываем.
 */
async function hydrateRecommendedOrder(env: Env, a: AnimeFull, g: Guide) {
  const ids = [...new Set(a.viewingOrder.map(v => v.id))].filter(id => id !== a.id);
  if (g.recommendedOrder || !ids.length || ids.length > 60) return;
  try {
    const rows = await env.DB.prepare(
      `SELECT data FROM guides WHERE anime_id IN (${ids.map(() => '?').join(',')}) AND json_type(data, '$.recommendedOrder') = 'object' ORDER BY updated_at DESC LIMIT 10`
    ).bind(...ids).all<{ data: string }>();
    for (const row of rows.results) {
      const order = validateWatchOrder(JSON.parse(row.data).recommendedOrder, a.viewingOrder);
      if (order) { g.recommendedOrder = order; return; }
    }
  } catch { /* Рекомендация не должна блокировать основной гайд. */ }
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
  if (g.arcs.length && g.missing) g.missing = g.missing.filter((x) => x !== 'arcs');
  if (g.arcs.length) delete g.aiPending;
  if (g.missing && !g.missing.length) {
    delete g.missing;
    delete g.incomplete;
    delete g.retryAfter;
  }
  g.source = 'manual';
  g.updatedAt = now();
  const result = await env.DB.prepare('UPDATE guides SET data = ?, source = ?, updated_at = ? WHERE anime_id = ? AND NOT EXISTS (SELECT 1 FROM guide_locks WHERE anime_id = ? AND expires_at > ?)').bind(JSON.stringify(g), g.source, g.updatedAt, animeId, animeId, now()).run();
  if (!result.meta.changes) throw new HttpError(409, 'Гайд сейчас собирается. Попробуй позже.');
  return g;
}
