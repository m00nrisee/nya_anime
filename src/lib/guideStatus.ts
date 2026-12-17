// Состояние гайда для интерфейса.
// Поля incomplete / aiPending / missing / retryAfter приходят с сервера и необязательны
// (контракт SYNC-005, тип Guide в shared/types; старые записи кэша их не содержат).
// retryAfter — ориентир следующей автоматической попытки сервера, не гарантия.
import type { Guide } from '../../shared/types';

export type GuidePart = NonNullable<Guide['missing']>[number];
export type GuideFlags = Pick<Guide, 'incomplete' | 'aiPending' | 'missing' | 'retryAfter'>;

export type GuideState =
  | { kind: 'ready' }
  | { kind: 'guest-pending' } // арки соберутся, когда тайтл откроет вошедший пользователь
  | { kind: 'partial'; missing: GuidePart[] | null; retryAfter: number | null } // missing = null: сервер не уточнил, чего нет
  | { kind: 'none' }; // данных об арках нет, и сервер не считает это сбоем

export function guideState(g: GuideFlags & { arcs: unknown[] }, loggedIn: boolean): GuideState {
  if (g.aiPending && !loggedIn) return { kind: 'guest-pending' };
  if (g.incomplete || g.aiPending) {
    const missing = Array.isArray(g.missing) && g.missing.length ? g.missing.filter((m) => m === 'arcs' || m === 'fillers') : null;
    return { kind: 'partial', missing: missing && missing.length ? missing : null, retryAfter: typeof g.retryAfter === 'number' && g.retryAfter > 0 ? g.retryAfter : null };
  }
  return g.arcs.length ? { kind: 'ready' } : { kind: 'none' };
}

const PART: Record<GuidePart, string> = { arcs: 'деление на арки', fillers: 'список филлеров' };

/** Текст про то, чего не хватает. Не обещает, что данные появятся, и не утверждает, что их нет. */
export function partialText(missing: GuidePart[] | null): string {
  if (!missing) return 'Часть данных для гайда пока не получена: MyAnimeList или ИИ не ответили.';
  const what = missing.map((m) => PART[m]);
  const list = what.length > 1 ? what.slice(0, -1).join(', ') + ' и ' + what[what.length - 1] : what[0];
  return `Пока не получено: ${list}. ${missing.length === 1 && missing[0] === 'fillers' ? 'Нет полного списка от источников филлеров.' : missing.length === 1 && missing[0] === 'arcs' ? 'Не удалось собрать арки.' : 'Не удалось получить все данные.'}`;
}

/** «Следующая попытка примерно через 3 ч» — или null, если время уже прошло / неизвестно. */
export function retryText(retryAfter: number | null, nowSec = Math.floor(Date.now() / 1000)): string | null {
  if (!retryAfter) return null;
  const left = retryAfter - nowSec;
  if (left <= 0) return 'Сервер попробует собрать гайд снова при следующем открытии.';
  if (left < 3600) return `Сервер попробует снова примерно через ${Math.max(1, Math.round(left / 60))} мин.`;
  return `Сервер попробует снова примерно через ${Math.round(left / 3600)} ч.`;
}

/** Элемент списка /api/guides: показывать ли его и как пометить. */
export interface GuideListItem extends GuideFlags {
  title: string | null;
  url: string | null;
  arcs: number;
  fillers: number;
  order?: number; // число элементов порядка просмотра (REPAIR-008); у старых ответов нет
  source: string;
}

export function listVisible(g: GuideListItem): boolean {
  if (!g.title || !g.url) return false;
  return g.arcs > 0 || g.fillers > 0 || (g.order ?? 0) > 1 || g.source === 'archive' || !!g.incomplete || !!g.aiPending;
}

/** 409 от сервера: гайд прямо сейчас собирает другой запрос (REPAIR-010). */
export const isBusy = (status: number | null | undefined) => status === 409;

export function listIncomplete(g: GuideListItem): boolean {
  return !!g.incomplete || !!g.aiPending;
}
