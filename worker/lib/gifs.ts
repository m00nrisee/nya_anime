// Поиск GIF через GIPHY. Ключ хранится на сервере; браузер получает только готовые метки.
import type { Ctx } from '../routes';
import { requireUser } from './auth';
import { limitAction } from './auth-limit';
import { HttpError, json, type Router } from './http';
import { GIF_ID, gifSrc, gifToken, type GifItem } from '../../shared/gif';

const GIPHY = 'https://api.giphy.com/v1/gifs/';
const PAGE = 24;
const MAX_OFFSET = 4999;

/** Ответ GIPHY → наши элементы: только понятный id и размеры картинки высотой 200 px. */
export function parseGiphy(raw: unknown): { items: GifItem[]; next: string | null } {
  const data = (raw as any)?.data;
  const items: GifItem[] = [];
  for (const r of Array.isArray(data) ? data : []) {
    const id = typeof r?.id === 'string' ? r.id : '';
    const f = r?.images?.fixed_height;
    const w = Math.round(Number(f?.width)), h = Math.round(Number(f?.height));
    if (!GIF_ID.test(id) || !(w > 0 && h > 0)) continue;
    items.push({ token: gifToken(id, w, h), preview: gifSrc(id, true), w, h, title: String(r.title || '').slice(0, 100) });
  }
  const p = (raw as any)?.pagination;
  const end = Number(p?.offset) + Number(p?.count);
  const next = Number.isFinite(end) && end > 0 && end < Number(p?.total_count) && end <= MAX_OFFSET ? String(end) : null;
  return { items, next };
}

export function registerGifRoutes(router: Router<Ctx>) {
  router.get('/api/gifs', async (req, { env, url, exec }) => {
    const u = await requireUser(req, env);
    if (!env.GIPHY_API_KEY) return json({ enabled: false, items: [], next: null });
    await limitAction(env, 'gifs:' + u.id, 120, 600, 'Слишком много поисков GIF, подожди пару минут');
    const q = (url.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
    const pos = url.searchParams.get('pos') ?? '';
    const p = new URLSearchParams({ limit: String(PAGE), rating: 'pg-13', bundle: 'messaging_non_clips' });
    if (q) { p.set('q', q); p.set('lang', 'ru'); }
    if (/^\d{1,4}$/.test(pos) && Number(pos) <= MAX_OFFSET) p.set('offset', pos);
    const path = (q ? 'search?' : 'trending?') + p;
    // Кэшируем без ключа в адресе: одинаковые поиски не идут в GIPHY повторно
    const cache = (globalThis as any).caches?.default as Cache | undefined;
    const ck = new Request('https://gif-cache.nya/' + path);
    const hit = await cache?.match(ck).catch(() => undefined);
    if (hit) return json({ enabled: true, ...(await hit.json() as object) });
    const res = await fetch(GIPHY + path + '&api_key=' + encodeURIComponent(env.GIPHY_API_KEY)).catch(() => null);
    if (!res || !res.ok) throw new HttpError(502, res?.status === 429 ? 'GIF сейчас перегружены, попробуй через пару минут' : 'Поиск GIF сейчас не отвечает');
    const out = parseGiphy(await res.json().catch(() => null));
    if (cache) exec.waitUntil(cache.put(ck, new Response(JSON.stringify(out), { headers: { 'cache-control': 'public, max-age=3600' } })).catch(() => undefined));
    return json({ enabled: true, ...out });
  });
}
