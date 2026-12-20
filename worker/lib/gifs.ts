// Поиск GIF через Tenor (Google). Ключ хранится на сервере; браузер получает только готовые метки.
import type { Ctx } from '../routes';
import type { Env } from '../env';
import { requireUser } from './auth';
import { limitAction } from './auth-limit';
import { HttpError, json, type Router } from './http';
import { GIF_HOST, gifToken, type GifItem } from '../../shared/gif';

const TENOR = 'https://tenor.googleapis.com/v2/';
const PATH = /^[A-Za-z0-9_-]{6,48}\/[A-Za-z0-9_.-]{1,100}\.gif$/;

/** Ответ Tenor → наши элементы: только картинки с media.tenor.com и понятными размерами. */
export function parseTenor(raw: unknown): { items: GifItem[]; next: string | null } {
  const res = (raw as any)?.results;
  const items: GifItem[] = [];
  for (const r of Array.isArray(res) ? res : []) {
    const f = r?.media_formats?.tinygif;
    const url = typeof f?.url === 'string' ? f.url : '';
    if (!url.startsWith(GIF_HOST)) continue;
    const path = url.slice(GIF_HOST.length);
    const [w, h] = Array.isArray(f.dims) ? f.dims : [];
    if (!PATH.test(path) || !(w > 0 && h > 0)) continue;
    items.push({ token: gifToken(path, w, h), preview: url, w: Math.round(w), h: Math.round(h), title: String(r.content_description || r.title || '').slice(0, 100) });
  }
  const next = typeof (raw as any)?.next === 'string' && /^[\w.:=-]{1,100}$/.test((raw as any).next) ? (raw as any).next : null;
  return { items, next };
}

export function registerGifRoutes(router: Router<Ctx>) {
  router.get('/api/gifs', async (req, { env, url, exec }) => {
    const u = await requireUser(req, env);
    if (!env.TENOR_API_KEY) return json({ enabled: false, items: [], next: null });
    await limitAction(env, 'gifs:' + u.id, 120, 600, 'Слишком много поисков GIF, подожди пару минут');
    const q = (url.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
    const pos = (url.searchParams.get('pos') ?? '').slice(0, 100);
    const p = new URLSearchParams({ client_key: 'nya', limit: '24', media_filter: 'tinygif', contentfilter: 'medium', locale: 'ru_RU', country: 'RU' });
    if (q) p.set('q', q);
    if (pos && /^[\w.:=-]+$/.test(pos)) p.set('pos', pos);
    const path = (q ? 'search?' : 'featured?') + p;
    // Кэшируем без ключа в адресе: одинаковые поиски не идут в Tenor повторно
    const cache = (globalThis as any).caches?.default as Cache | undefined;
    const ck = new Request('https://gif-cache.nya/' + path);
    const hit = await cache?.match(ck).catch(() => undefined);
    if (hit) return json({ enabled: true, ...(await hit.json() as object) });
    const res = await fetch(TENOR + path + '&key=' + encodeURIComponent(env.TENOR_API_KEY)).catch(() => null);
    if (!res || !res.ok) throw new HttpError(502, 'Поиск GIF сейчас не отвечает');
    const out = parseTenor(await res.json().catch(() => null));
    if (cache) exec.waitUntil(cache.put(ck, new Response(JSON.stringify(out), { headers: { 'cache-control': 'public, max-age=3600' } })).catch(() => undefined));
    return json({ enabled: true, ...out });
  });
}
