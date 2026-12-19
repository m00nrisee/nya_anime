import { useEffect, useState } from 'react';
import { noteNightEpisode } from '../lib/afterPlus';
import type { AnimeFull, Entry } from '../../shared/types';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { I, Poster, useToast } from './ui';

// Ушёл смотреть на Yummy → вернулся во вкладку: спрашиваем, досмотрел ли серию.
const KEY = 'nya-watch';
const MIN_AWAY = 4 * 60_000;     // меньше серии не спрашиваем: скорее всего просто заглянул
const MAX_AWAY = 8 * 3600_000;   // через полдня вопрос уже не к месту

type Pending = { slug: string; at: number };
type Ask = { anime: AnimeFull; entry: Entry | null; next: number; single: boolean };

const slugFrom = (href: string) => /yummy-ani\.me\/catalog\/item\/([^/?#]+)/.exec(href)?.[1] ?? null;

/** Уведомить открытые страницы, что запись трекера изменилась. */
export const entryChanged = (e: Entry) => window.dispatchEvent(new CustomEvent<Entry>('nya:entry', { detail: e }));

export function WatchReturn() {
  const { user } = useAuth();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (!user) return;
    const onClick = (ev: MouseEvent) => {
      const a = (ev.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      const slug = a && slugFrom(a.href);
      if (slug) localStorage.setItem(KEY, JSON.stringify({ slug, at: Date.now() } satisfies Pending));
    };
    const onBack = async () => {
      if (document.visibilityState !== 'visible') return;
      let p: Pending | null = null;
      try { p = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* испорчено — забываем */ }
      if (!p) return;
      const away = Date.now() - p.at;
      if (away < MIN_AWAY) return;
      localStorage.removeItem(KEY);
      if (away > MAX_AWAY) return;
      try {
        const r = await api.get<{ anime: AnimeFull; entry: Entry | null }>('/api/anime/' + encodeURIComponent(decodeURIComponent(p.slug)));
        const e = r.entry;
        // Уже отметил сам (на сайте, в боте или в расширении) — не переспрашиваем
        if (e && e.updatedAt * 1000 > p.at) return;
        if (e && (e.status === 'completed' || e.status === 'dropped')) return;
        const a = r.anime;
        const total = a.episodes?.count || a.episodes?.aired || 0;
        const single = a.kindAlias === 'movie' || total === 1;
        const next = (e?.episode ?? 0) + 1;
        if (a.statusAlias === 'announcement') return;
        if (!single && next > (a.episodes?.aired || total)) return;
        setAsk({ anime: a, entry: e, next, single });
      } catch { /* сеть или тайтл пропал — молча пропускаем */ }
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);
    document.addEventListener('visibilitychange', onBack);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('auxclick', onClick, true);
      document.removeEventListener('visibilitychange', onBack);
    };
  }, [user]);

  if (!ask) return null;
  const a = ask.anime;
  const yes = async () => {
    setBusy(true);
    try {
      const r = ask.single
        ? await api.put<{ entry: Entry }>('/api/entries/' + a.id, { status: 'completed' })
        : await api.post<{ entry: Entry }>(`/api/entries/${a.id}/plus`);
      entryChanged(r.entry);
      const night = noteNightEpisode();
      if (night) toast({ text: night, kind: 'info' });
      setAsk(null);
    } catch { setBusy(false); }
  };
  return (
    <div className="watch-return" role="dialog" aria-label="Досмотрел серию?">
      <Poster src={a.poster} alt="" style={{ width: 54, height: 76, borderRadius: 10, flexShrink: 0 }} />
      <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
        <span className="muted" style={{ fontSize: 13 }}>С возвращением!</span>
        <b style={{ fontSize: 16, lineHeight: 1.3 }}>{ask.single ? 'Посмотрел' : `Досмотрел ${ask.next}-ю серию`}?</b>
        <span className="ellipsis" style={{ fontSize: 14, color: 'var(--text-2)' }}>{a.title}</span>
        <div className="row" style={{ gap: 8, marginTop: 8 }}>
          <button className="btn primary sm" style={{ boxShadow: 'none' }} disabled={busy} onClick={yes}><I.check size={14} />{ask.single ? 'Да' : `Да, +1`}</button>
          <button className="btn ghost sm" onClick={() => setAsk(null)}>Ещё нет</button>
        </div>
      </div>
    </div>
  );
}
