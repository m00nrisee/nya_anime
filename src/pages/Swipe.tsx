import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { AnimeCard, Status } from '../../shared/types';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Poster, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import './quiz.css';

type Item = AnimeCard & { mine?: { status: Status } | null };
const SEEN = 'nya:swiped';
const readSeen = (): number[] => { try { const v = JSON.parse(localStorage.getItem(SEEN) || '[]'); return Array.isArray(v) ? v.filter(Number.isInteger) : []; } catch { return []; } };
const ALLOWED = ['genres', 'types', 'ep_from', 'ep_to', 'from_year', 'to_year', 'min_rating', 'sort'];

/** Режим свайпов: по одной карточке. Вправо — «В планы», влево — «Не моё», вверх — открыть. */
export default function Swipe() {
  const { user } = useAuth();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [deck, setDeck] = useState<Item[]>([]);
  const [offset, setOffset] = useState(() => Math.floor(Math.random() * 4) * 36);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [end, setEnd] = useState(false);
  const [drag, setDrag] = useState(0);
  const [fly, setFly] = useState<'left' | 'right' | null>(null);
  const [count, setCount] = useState({ want: 0, skip: 0 });
  const start = useRef<number | null>(null);
  const base = (() => { const p = new URLSearchParams(); for (const k of ALLOWED) for (const v of sp.getAll(k)) p.append(k, v); if (!p.get('sort')) p.set('sort', 'popular'); return p; })();
  const key = base.toString();

  const more = useCallback(async (off: number) => {
    setBusy(true); setErr('');
    try {
      const seen = new Set(readSeen());
      let got: Item[] = [], o = off;
      for (let tries = 0; tries < 4 && got.length < 6; tries++, o += 36) {
        const p = new URLSearchParams(key); p.set('limit', '36'); p.set('offset', String(o)); if (user) p.set('hide_watched', '1');
        const page = (await api.get<{ items: Item[] }>('/api/anime/catalog?' + p)).items;
        if (!page.length) { setEnd(true); break; }
        got = got.concat(page.filter((a) => !seen.has(a.id) && !a.mine));
      }
      setOffset(o);
      setDeck((d) => [...d, ...got.filter((a) => !d.some((x) => x.id === a.id))]);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }, [key, user]);

  useEffect(() => { setDeck([]); setEnd(false); void more(offset); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (deck.length < 4 && !busy && !end && !err) void more(offset); }, [deck.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = deck[0];
  const decide = useCallback(async (dir: 'left' | 'right' | 'up') => {
    if (!cur || fly) return;
    if (dir === 'up') return nav('/anime/' + cur.url);
    if (dir === 'right' && !user) return toast({ text: 'Войди, чтобы добавлять в планы', action: { label: 'Войти', run: () => nav('/login?next=' + encodeURIComponent('/swipe?' + key)) } });
    setFly(dir);
    try { localStorage.setItem(SEEN, JSON.stringify([...readSeen(), cur.id].slice(-3000))); } catch { /* приватный режим */ }
    window.setTimeout(() => { setDeck((d) => d.slice(1)); setFly(null); setDrag(0); }, 220);
    setCount((c) => (dir === 'right' ? { ...c, want: c.want + 1 } : { ...c, skip: c.skip + 1 }));
    try {
      if (dir === 'right') await api.put('/api/entries/' + cur.id, { status: 'planned' });
      else if (user) await api.post('/api/dismissed', { kind: 'rec', animeId: cur.id, title: cur.title, poster: cur.poster });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  }, [cur, fly, user, nav, toast, key]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); void decide('left'); }
      if (e.key === 'ArrowRight') { e.preventDefault(); void decide('right'); }
      if (e.key === 'ArrowUp' || e.key === 'Enter') { e.preventDefault(); void decide('up'); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [decide]);

  const onDown = (e: React.PointerEvent) => { start.current = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const onMove = (e: React.PointerEvent) => { if (start.current !== null) setDrag(e.clientX - start.current); };
  const onUp = () => { const d = drag; start.current = null; if (d > 90) void decide('right'); else if (d < -90) void decide('left'); else setDrag(0); };

  const shift = fly === 'right' ? 600 : fly === 'left' ? -600 : drag;
  return (
    <main className="wrap col swipe" style={{ gap: 18, paddingBottom: 64 }}>
      <PageHead title="Свайпы" count={count.want || count.skip ? `в планы ${count.want} · пропущено ${count.skip}` : undefined} side={<Link to="/quiz" className="btn ghost sm"><I.sparkle size={15} />Квиз</Link>} />
      {err ? <ErrorBox text={err} retry={() => more(offset)} /> : null}
      <div className="swipe-stage">
        {cur ? (
          <article className="swipe-card" style={{ transform: `translateX(${shift}px) rotate(${shift / 25}deg)`, transition: start.current !== null ? 'none' : 'transform 0.22s ease' }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <Poster src={cur.poster} alt="" className="swipe-poster" />
            {shift > 40 ? <span className="swipe-stamp want">В планы</span> : shift < -40 ? <span className="swipe-stamp skip">Не моё</span> : null}
            <div className="swipe-info">
              <b className="swipe-title">{cur.title}</b>
              <span className="swipe-meta">{cur.rating ? <><I.star size={13} style={{ color: 'var(--yellow)', verticalAlign: '-2px' }} /> {cur.rating.toFixed(1)} · </> : null}{[cur.kind, cur.year, cur.genres.slice(0, 3).join(', ')].filter(Boolean).join(' · ')}</span>
              {cur.blurb ? <p className="swipe-blurb">{cur.blurb}</p> : null}
            </div>
          </article>
        ) : busy ? <div className="swipe-card swipe-empty">Подбираем…</div> : (
          <div className="swipe-card swipe-empty col" style={{ gap: 10 }}>
            <b>Карточки закончились</b>
            <span className="muted">Попробуй другие условия в квизе.</span>
            <Link className="btn primary sm" to="/quiz">Пройти квиз</Link>
          </div>
        )}
      </div>
      <div className="swipe-btns">
        <button className="swipe-btn skip" aria-label="Не моё (стрелка влево)" disabled={!cur} onClick={() => decide('left')}><I.x size={26} /></button>
        <button className="swipe-btn open" aria-label="Открыть тайтл (стрелка вверх)" disabled={!cur} onClick={() => decide('up')}><I.eye size={22} /></button>
        <button className="swipe-btn want" aria-label="В планы (стрелка вправо)" disabled={!cur} onClick={() => decide('right')}><I.bookmark size={24} /></button>
      </div>
      <p className="faint" style={{ textAlign: 'center', fontSize: 13, margin: 0 }}>Тяни карточку или жми ← и →. «Не моё» больше не покажется в подборках.</p>
    </main>
  );
}
