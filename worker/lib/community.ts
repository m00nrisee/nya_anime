// Чистые функции сообщества: проверка текста, правила личных сообщений, вид автора.
import type { Author, DmPolicy, ListPrefs, ListsAudience, ProfileLinks } from '../../shared/community';
import { isAudience, validLinks, validListPrefs } from '../../shared/community';
import { assertClean } from './moderation';
import { HttpError } from './http';
import { GIF_MAX, gifCount, gifLabel } from '../../shared/gif';

const BIDI = /[\u202a-\u202e\u2066-\u2069\u200e\u200f]/g;
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f]/g;

/** Текст комментария или сообщения: без управляющих символов, не больше двух пустых строк подряд. */
export function cleanBody(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(BIDI, '').replace(CONTROL, '').replace(/[ \u00a0]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (s.length < 1 || s.length > max) return null;
  if (gifCount(s) > GIF_MAX) throw new HttpError(400, `Не больше ${GIF_MAX} GIF в одном сообщении`);
  assertClean(gifLabel(s));
  return s;
}

/** Похоже на ссылку: новым аккаунтам ссылки запрещены (защита от спама). */
export const hasLink = (s: string) => /(https?:\/\/|www\.|t\.me\/|\b[a-z0-9-]{2,}\.(ru|com|net|org|me|io|tv|xyz|top|cc|link|site|online|app|gg|su|uk)\b)/i.test(gifLabel(s));

export const LINK_AGE = 3 * 86400;

export const excerpt = (s: string, n = 120) => {
  const one = gifLabel(s).replace(/\s+/g, ' ').trim();
  return one.length > n ? one.slice(0, n - 1).trimEnd() + '…' : one;
};

export const isPolicy = (v: unknown): v is DmPolicy => v === 'all' || v === 'mutual' || v === 'none';

/** Можно ли написать: собеседник разрешил всем, взаимным подпискам, или уже сам писал в этот диалог. */
export function policyAllows(policy: DmPolicy, mutual: boolean, theyWroteFirst: boolean) {
  if (theyWroteFirst) return true;
  return policy === 'all' || (policy === 'mutual' && mutual);
}

export const pair = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);

/** Строка профиля → автор. Закрытый или скрытый модератором профиль не раскрывается. */
export function toAuthor(r: { handle?: string | null; display_name?: string | null; avatar?: string | null; enabled?: number | null; moderated?: number | null; badge?: string | null } | null | undefined): Author | null {
  if (!r || !r.handle || !r.display_name || !r.enabled || r.moderated) return null;
  return { handle: r.handle, displayName: r.display_name, avatar: r.avatar ?? null, ...(r.badge === 'owner' ? { badge: 'owner' as const } : {}) };
}

/** Постер для аватара: только https://static.yani.tv без параметров. */
export function safeAvatar(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 300) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && u.hostname === 'static.yani.tv' && !u.port && !u.username && !u.password && /\.(webp|jpe?g|png)$/i.test(u.pathname) ? u.origin + u.pathname : null;
  } catch {
    return null;
  }
}

/** Дополнительные настройки профиля. undefined — поле не передано, null — ошибка.
 * Аватарка через эти настройки больше не задаётся: только загрузка своей картинки (/api/me/avatar). */
export function parseProfileExtras(v: unknown): { bio?: string; showLists?: boolean; dmPolicy?: DmPolicy; listsAudience?: ListsAudience; listPrefs?: ListPrefs; links?: ProfileLinks; showOnline?: boolean } | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const out: { bio?: string; showLists?: boolean; dmPolicy?: DmPolicy; listsAudience?: ListsAudience; listPrefs?: ListPrefs; links?: ProfileLinks; showOnline?: boolean } = {};
  if (r.bio !== undefined) {
    if (r.bio === '') out.bio = '';
    else { const b = cleanBody(r.bio, 300); if (b === null) return null; out.bio = b; }
  }
  if (r.showLists !== undefined) { if (typeof r.showLists !== 'boolean') return null; out.showLists = r.showLists; }
  if (r.dmPolicy !== undefined) { if (!isPolicy(r.dmPolicy)) return null; out.dmPolicy = r.dmPolicy; }
  if (r.listsAudience !== undefined) { if (!isAudience(r.listsAudience)) return null; out.listsAudience = r.listsAudience; }
  else if (out.showLists !== undefined) out.listsAudience = out.showLists ? 'all' : 'none';
  if (r.listPrefs !== undefined) { const p = validListPrefs(r.listPrefs); if (!p) return null; out.listPrefs = p; }
  if (r.links !== undefined) { const l = validLinks(r.links); if (!l) return null; out.links = l; }
  if (r.showOnline !== undefined) { if (typeof r.showOnline !== 'boolean') return null; out.showOnline = r.showOnline; }
  return out;
}

/** Может ли посетитель видеть списки владельца. */
export function listsVisible(audience: ListsAudience, viewer: { own: boolean; authed: boolean; mutual: boolean }) {
  if (viewer.own) return true;
  return audience === 'all' || (audience === 'auth' && viewer.authed) || (audience === 'mutual' && viewer.mutual);
}
