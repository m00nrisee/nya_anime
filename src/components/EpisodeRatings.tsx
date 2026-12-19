import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { plural } from '../lib/format';
import { I, useToast } from './ui';
import './episodeRatings.css';

type Resp = { items: { episode: number; avg: number; count: number }[]; mine: Record<number, number> };
const COLORS = ['#e5484d', '#f0883e', '#e8c547', '#7cc86a', '#2fbf8f'];
const colorOf = (avg: number) => COLORS[Math.max(0, Math.min(4, Math.round(avg) - 1))];

/** Оценки отдельных серий 1–5: график по сериям и своя оценка просмотренных. */
export function EpisodeRatings({ animeId, episodes, progress }: { animeId: number; episodes: number; progress: number | null }) {
  const [data, setData] = useState<Resp | null>(null);
  const [ep, setEp] = useState(progress && progress > 0 ? Math.min(progress, episodes || progress) : 1);
  const toast = useToast();
  useEffect(() => { api.get<Resp>(`/api/anime/${animeId}/episode-ratings`).then(setData).catch(() => setData({ items: [], mine: {} })); }, [animeId]);
  // Прогресс приходит позже карточки: по умолчанию — последняя просмотренная серия
  useEffect(() => { if (progress && progress > 0) setEp(Math.min(progress, episodes || progress)); }, [progress, episodes]);
  if (!data) return null;
  const n = Math.max(episodes, ...data.items.map((i) => i.episode), 0);
  const by = new Map(data.items.map((i) => [i.episode, i]));
  const canRate = progress != null && progress > 0;
  const rate = async (score: number | null) => {
    try {
      const r = await api.put<{ episode: number; avg: number | null; count: number }>(`/api/anime/${animeId}/episode-ratings`, { episode: ep, score });
      setData((d) => {
        if (!d) return d;
        const items = d.items.filter((i) => i.episode !== ep);
        if (r.avg) items.push({ episode: ep, avg: r.avg, count: r.count });
        const mine = { ...d.mine };
        if (score) mine[ep] = score; else delete mine[ep];
        return { items: items.sort((a, b) => a.episode - b.episode), mine };
      });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const best = [...data.items].filter((i) => i.count >= 2).sort((a, b) => b.avg - a.avg)[0];
  return (
    <div className="eprate col" style={{ gap: 14 }}>
      {n > 1 && data.items.length ? (
        <>
          <div className="eprate-chart" role="img" aria-label={`Средние оценки серий${best ? `, лучшая — ${best.episode}-я` : ''}`}>
            {Array.from({ length: Math.min(n, 400) }, (_, i) => i + 1).map((e) => {
              const it = by.get(e);
              return <span key={e} className={'eprate-bar' + (data.mine[e] ? ' mine' : '')} title={it ? `${e}-я серия: ${it.avg.toFixed(1).replace('.', ',')} из 5 · ${it.count} ${plural(it.count, 'оценка', 'оценки', 'оценок')}` : `${e}-я серия: нет оценок`}>
                <i style={{ height: it ? `${(it.avg / 5) * 100}%` : '3px', background: it ? colorOf(it.avg) : undefined }} />
              </span>;
            })}
          </div>
          <div className="row muted eprate-legend"><span>1</span><span className="grow" />{best ? <span>Лучшая по оценкам — <b>{best.episode}-я</b> ({best.avg.toFixed(1).replace('.', ',')})</span> : null}<span className="grow" /><span>{n}</span></div>
        </>
      ) : <p className="muted" style={{ margin: 0, fontSize: 14 }}>Серии ещё никто не оценивал{canRate ? ' — будь первым' : ''}.</p>}
      {canRate ? (
        <div className="row eprate-me">
          <label className="row" style={{ gap: 8 }}>
            <span className="muted" style={{ fontSize: 14 }}>Твоя оценка</span>
            <select className="eprate-sel" value={ep} onChange={(e) => setEp(Number(e.target.value))} aria-label="Серия">
              {Array.from({ length: Math.min(progress!, 5000) }, (_, i) => progress! - i).map((e) => <option key={e} value={e}>{e}-я серия{data.mine[e] ? ` · ${data.mine[e]}★` : ''}</option>)}
            </select>
          </label>
          <div className="row eprate-stars" role="radiogroup" aria-label={`Оценка ${ep}-й серии`}>
            {[1, 2, 3, 4, 5].map((s) => (
              <button key={s} role="radio" aria-checked={data.mine[ep] === s} aria-label={`${s} из 5`} className={(data.mine[ep] ?? 0) >= s ? 'on' : ''} onClick={() => rate(data.mine[ep] === s ? null : s)}><I.star size={20} /></button>
            ))}
          </div>
        </div>
      ) : <span className="faint" style={{ fontSize: 13 }}>Оценивать можно серии, отмеченные в трекере.</span>}
    </div>
  );
}
