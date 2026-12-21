import { useEffect, useRef } from 'react';
import { api } from './api';
import { DEFAULT_NOTIFY, inQuiet, type NotifyPrefs } from '../../shared/notices';

/** Настройки уведомлений аккаунта, общие для шапки и страницы настроек. */
let prefs: NotifyPrefs = DEFAULT_NOTIFY;
let loaded: Promise<NotifyPrefs> | null = null;
export const notifyPrefs = () => prefs;
export function loadNotifyPrefs(force = false) {
  if (!loaded || force) loaded = api.get<{ prefs: NotifyPrefs }>('/api/me/notify-prefs').then((r) => (prefs = r.prefs)).catch(() => prefs);
  return loaded;
}
export async function saveNotifyPrefs(p: Partial<NotifyPrefs>) {
  const r = await api.put<{ prefs: NotifyPrefs }>('/api/me/notify-prefs', p);
  prefs = r.prefs;
  loaded = Promise.resolve(prefs);
  return prefs;
}

export type Fresh = { id: number; kind: string; actor: string | null; handle: string | null; animeUrl: string | null; animeTitle: string | null; episode: number | null; achievement: string | null; roomCode?: string | null; post: { id: number; title: string } | null };

/** Короткий текст и ссылка для всплывающего уведомления. */
export function describeFresh(n: Fresh): { text: string; to: string } {
  const who = n.actor ?? 'Кто-то';
  switch (n.kind) {
    case 'reply': return { text: `${who} ответил(а) на твой комментарий`, to: '/notifications' };
    case 'post_comment': return { text: `${who} прокомментировал(а) твою публикацию${n.post ? ` «${n.post.title}»` : ''}`, to: n.post ? '/news/' + n.post.id + '#comments' : '/notifications' };
    case 'like': return { text: `${who}: нравится твой комментарий`, to: '/notifications' };
    case 'follow': return { text: `${who} хочет в друзья`, to: '/people?tab=requests' };
    case 'friend': return { text: `${who} теперь в друзьях`, to: n.handle ? '/u/' + n.handle : '/people' };
    case 'post_like': return { text: `${who}: нравится твоя новость${n.post ? ` «${n.post.title}»` : ''}`, to: n.post ? '/news/' + n.post.id : '/news' };
    case 'news': return { text: `${who} опубликовал(а) новость${n.post ? `: ${n.post.title}` : ''}`, to: n.post ? '/news/' + n.post.id : '/news' };
    case 'episode': return { text: `Вышла ${n.episode ?? 'новая'} серия: ${n.animeTitle ?? 'тайтл из списка'}`, to: n.animeUrl ? '/anime/' + n.animeUrl : '/calendar' };
    case 'room_invite': return { text: `${who} приглашает смотреть вместе${n.animeTitle ? ': ' + n.animeTitle : ''}`, to: n.roomCode && /^[a-z0-9]{8}$/.test(n.roomCode) ? '/rooms/' + n.roomCode : '/notifications' };
    case 'achievement': return { text: `Новое достижение: ${n.achievement ?? ''}`, to: '/notifications' };
    default: return { text: 'Новое уведомление', to: '/notifications' };
  }
}

/**
 * Следит за счётчиком последнего уведомления: когда приходит новое — показывает всплывашку
 * на сайте или системное уведомление браузера (если вкладка свёрнута и это разрешено).
 */
export function useNoticePopups(last: number | undefined, on: boolean, show: (n: Fresh, d: { text: string; to: string }) => void) {
  const seen = useRef<number | null>(null);
  useEffect(() => { if (on) void loadNotifyPrefs(); else seen.current = null; }, [on]);
  useEffect(() => {
    if (!on || last === undefined) return;
    if (seen.current === null) { seen.current = last; return; } // первая загрузка — ничего не показываем
    if (last <= seen.current) return;
    const since = seen.current;
    seen.current = last;
    void (async () => {
      const p = await loadNotifyPrefs();
      if (inQuiet(p.quiet, new Date().getHours())) return;
      const r = await api.get<{ items: Fresh[] }>(`/api/notifications/fresh?since=${since}`).catch(() => ({ items: [] as Fresh[] }));
      for (const n of r.items.slice(0, 3).reverse()) {
        const d = describeFresh(n);
        const hidden = document.visibilityState !== 'visible';
        if (p.browser && hidden && 'Notification' in window && Notification.permission === 'granted') {
          try {
            const sys = new Notification('Nya Anime', { body: d.text, tag: 'nya-' + n.id, icon: '/favicon.svg' });
            sys.onclick = () => { window.focus(); location.assign(d.to); };
          } catch { /* браузер не дал показать */ }
        } else if (p.popup) show(n, d);
      }
    })();
  }, [last, on, show]);
}
