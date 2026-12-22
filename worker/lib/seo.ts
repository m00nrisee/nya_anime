// Превью ссылок (Open Graph) и карта сайта. Telegram, VK и поисковики не выполняют JS,
// поэтому для страниц тайтлов, профилей, публикаций, коллекций и франшиз сервер сам
// вписывает название, описание и картинку в index.html.
import type { Env } from '../env';
import { imageKeys, imgUrl, stripImages } from '../../shared/news';
import { getAnime } from './yani';
import franchises from '../data/franchises.json';

export interface PageMeta { title: string; description: string; image: string | null; type: 'website' | 'profile' | 'article' | 'video.tv_show' }

const SITE = 'Nya Anime';
const DEFAULT_DESC = 'Трекер аниме: где остановился, что выходит, порядок просмотра франшиз, статистика и сообщество.';
/** Пути, для которых сервер собирает превью. Должны совпадать с run_worker_first в wrangler.jsonc. */
export const META_PATHS = /^\/(anime|u|news|c|franchises)\/[^/]+\/?$/;

/** Те же заголовки защиты, что в public/_headers: страницы, собранные сервером, мимо _headers. */
export const PAGE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' https: data: blob:; media-src 'self' https: blob:; frame-src https:; connect-src 'self' https: wss:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
};

/** Текст для описания: без переносов и разметки, не длиннее n символов. */
export function clip(s: string | null | undefined, n = 200): string {
  const t = String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t;
}

/** Картинка только по https (или со своего сайта). */
function img(origin: string, raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null;
  const v = raw.startsWith('//') ? 'https:' + raw : raw;
  if (v.startsWith('/')) return origin + v;
  return /^https:\/\/[^\s"'<>]+$/.test(v) ? v : null;
}

type Fr = { key: string; title: string; poster: string | null; from: number | null; to: number | null; genres: string[]; parts: unknown[] };

export async function metaFor(env: Env, url: URL): Promise<PageMeta | null> {
  const m = url.pathname.match(/^\/([a-z]+)\/([^/]+)\/?$/);
  if (!m) return null;
  const [, kind, raw] = m;
  let key: string;
  try { key = decodeURIComponent(raw); } catch { return null; }
  if (key.length > 200) return null;
  if (kind === 'anime') {
    const a = await getAnime(key);
    const bits = [a.kind, a.year, a.genres?.slice(0, 3).join(', ')].filter(Boolean).join(' · ');
    return { title: a.title, description: clip([bits, a.description].filter(Boolean).join('. ')) || DEFAULT_DESC, image: img(url.origin, a.posterFull ?? a.poster), type: 'video.tv_show' };
  }
  if (kind === 'u') {
    const p = await env.DB.prepare('SELECT handle, display_name, bio, avatar FROM social_profiles WHERE handle = ? COLLATE NOCASE AND enabled = 1 AND moderated = 0').bind(key).first<{ handle: string; display_name: string; bio: string | null; avatar: string | null }>();
    if (!p) return null;
    return { title: `${p.display_name} (@${p.handle})`, description: clip(p.bio) || `Профиль @${p.handle} на ${SITE}: списки аниме, статистика и достижения.`, image: img(url.origin, p.avatar), type: 'profile' };
  }
  if (kind === 'news') {
    const id = Number(key);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    const p = await env.DB.prepare("SELECT p.title, p.body, p.anime_poster, p.cover FROM posts p JOIN social_profiles s ON s.user_id = p.user_id WHERE p.id = ? AND p.state = 'visible' AND s.moderated = 0").bind(id).first<{ title: string; body: string; anime_poster: string | null; cover: string | null }>();
    if (!p) return null;
    const first = imageKeys(p.body)[0];
    return { title: p.title, description: clip(stripImages(p.body)), image: img(url.origin, p.cover ?? (first ? imgUrl(first) : p.anime_poster)), type: 'article' };
  }
  if (kind === 'c') {
    const id = Number(key);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    const c = await env.DB.prepare(`SELECT c.name, c.note, (SELECT ci.poster FROM collection_items ci WHERE ci.collection_id = c.id AND ci.poster IS NOT NULL ORDER BY ci.position LIMIT 1) AS poster,
      (SELECT COUNT(*) FROM collection_items ci WHERE ci.collection_id = c.id) AS n
      FROM collections c JOIN social_profiles s ON s.user_id = c.user_id WHERE c.id = ? AND c.is_public = 1 AND s.enabled = 1 AND s.moderated = 0`).bind(id).first<{ name: string; note: string; poster: string | null; n: number }>();
    if (!c) return null;
    return { title: `Коллекция «${c.name}»`, description: clip(c.note) || `${c.n} аниме в коллекции на ${SITE}.`, image: img(url.origin, c.poster), type: 'website' };
  }
  if (kind === 'franchises') {
    const f = (franchises as Fr[]).find((x) => x.key === key);
    if (!f) return null;
    const years = f.from ? (f.to && f.to !== f.from ? `${f.from}–${f.to}` : String(f.from)) : '';
    return { title: `${f.title}: порядок просмотра`, description: clip(`Все части франшизы по порядку: ${f.parts.length}. ${[years, f.genres.slice(0, 3).join(', ')].filter(Boolean).join(' · ')}`), image: img(url.origin, f.poster), type: 'website' };
  }
  return null;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Теги превью для <head>. Все значения экранированы. */
export function metaTags(meta: PageMeta, pageUrl: string): string {
  const full = `${meta.title} — ${SITE}`;
  const tags = [
    ['property', 'og:site_name', SITE], ['property', 'og:type', meta.type], ['property', 'og:title', meta.title],
    ['property', 'og:description', meta.description], ['property', 'og:url', pageUrl], ['property', 'og:locale', 'ru_RU'],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', full], ['name', 'twitter:description', meta.description],
    ['property', 'og:image', meta.image || new URL(pageUrl).origin + '/og-default.png'], ['name', 'twitter:image', meta.image || new URL(pageUrl).origin + '/og-default.png'],
  ];
  return tags.map(([a, k, v]) => `<meta ${a}="${k}" content="${esc(v)}">`).join('') + `<link rel="canonical" href="${esc(pageUrl)}">`;
}

/** index.html с превью для страницы. При любой ошибке — обычная страница: сайт важнее превью. */
/** Публичный адрес сайта: в проде всегда https (за прокси Cloudflare url может прийти как http). */
export const siteOrigin = (url: URL) => (url.hostname === 'localhost' || url.hostname === '127.0.0.1' ? url.origin : 'https://' + url.host);

export async function pageWithMeta(req: Request, env: Env, url: URL): Promise<Response> {
  const res = await env.ASSETS.fetch(req);
  if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return res;
  let meta: PageMeta | null = null;
  try {
    meta = await Promise.race([metaFor(env, url), new Promise<null>((r) => setTimeout(() => r(null), 2500))]);
  } catch { meta = null; }
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(PAGE_HEADERS)) headers.set(k, v);
  headers.set('cache-control', 'no-cache');
  const out = new Response(res.body, { status: res.status, headers });
  if (!meta) return out;
  const pageUrl = siteOrigin(url) + url.pathname;
  const drop = { element(e: Element) { e.remove(); } };
  return new HTMLRewriter()
    .on('meta[property^="og:"]', drop)
    .on('meta[name^="twitter:"]', drop)
    .on('title', { element(e) { e.setInnerContent(`${meta!.title} — ${SITE}`); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute('content', meta!.description); } })
    .on('head', { element(e) { e.append(metaTags(meta!, pageUrl), { html: true }); } })
    .transform(out);
}

/** Карта сайта: разделы, документы, франшизы, открытые профили, публикации и тайтлы из списков. */
export async function sitemap(env: Env, origin: string): Promise<Response> {
  const fixed = ['/', '/catalog', '/catalog/ongoing', '/catalog/announces', '/calendar', '/top', '/genres', '/franchises', '/community', '/news', '/people', '/about', '/rules', '/privacy', '/copyright'];
  const [profiles, posts, anime] = await Promise.all([
    env.DB.prepare('SELECT handle FROM social_profiles WHERE enabled = 1 AND moderated = 0 ORDER BY updated_at DESC LIMIT 5000').all<{ handle: string }>(),
    env.DB.prepare("SELECT id FROM posts WHERE state = 'visible' ORDER BY id DESC LIMIT 5000").all<{ id: number }>(),
    env.DB.prepare('SELECT url FROM entries WHERE url IS NOT NULL GROUP BY url ORDER BY COUNT(*) DESC LIMIT 20000').all<{ url: string }>(),
  ]);
  const paths = [
    ...fixed,
    ...(franchises as Fr[]).map((f) => '/franchises/' + encodeURIComponent(f.key)),
    ...anime.results.map((r) => '/anime/' + encodeURIComponent(r.url)),
    ...profiles.results.map((r) => '/u/' + encodeURIComponent(r.handle)),
    ...posts.results.map((r) => '/news/' + r.id),
  ];
  const body = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + [...new Set(paths)].slice(0, 50000).map((p) => `<url><loc>${esc(origin + p)}</loc></url>`).join('\n') + '\n</urlset>\n';
  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
