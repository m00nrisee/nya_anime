import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AnimeCard } from '../../shared/types';
import { PageHead, PCard } from '../components/layout';
import { ErrorBox, I, Skeleton } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import './quiz.css';

type Opt = { id: string; label: string; sub?: string; q: Record<string, string | string[]> };
const YEAR = new Date().getFullYear();
const STEPS: { key: string; title: string; opts: Opt[] }[] = [
  { key: 'mood', title: 'Какое настроение?', opts: [
    { id: 'fun', label: 'Посмеяться', q: { genres: '16' } },
    { id: 'cry', label: 'Прочувствовать', sub: 'драма', q: { genres: '15' } },
    { id: 'action', label: 'Адреналин', sub: 'экшен', q: { genres: '63' } },
    { id: 'thrill', label: 'Пощекотать нервы', sub: 'триллер', q: { genres: '35' } },
    { id: 'love', label: 'Про любовь', q: { genres: '33' } },
    { id: 'mind', label: 'Подумать', sub: 'психология', q: { genres: '98' } },
    { id: 'mystery', label: 'Разгадать загадку', sub: 'детектив', q: { genres: '14' } },
    { id: 'chill', label: 'Расслабиться', sub: 'повседневность', q: { genres: '86' } },
    { id: 'world', label: 'Сбежать в другой мир', sub: 'фэнтези', q: { genres: '42' } },
    { id: 'sport', label: 'Спорт и азарт', q: { genres: '91' } },
  ] },
  { key: 'time', title: 'Сколько времени есть?', opts: [
    { id: 'evening', label: 'Один вечер', sub: 'фильм', q: { types: 'movie' } },
    { id: 'short', label: 'Пара вечеров', sub: 'до 13 серий', q: { types: 'tv', ep_to: '13' } },
    { id: 'season', label: 'Пара недель', sub: '14–30 серий', q: { types: 'tv', ep_from: '14', ep_to: '30' } },
    { id: 'long', label: 'Надолго', sub: 'больше 30 серий', q: { types: 'tv', ep_from: '31' } },
    { id: 'any', label: 'Неважно', q: {} },
  ] },
  { key: 'era', title: 'Новое или проверенное временем?', opts: [
    { id: 'new', label: 'Посвежее', sub: `${YEAR - 3}–${YEAR}`, q: { from_year: String(YEAR - 3) } },
    { id: 'mid', label: 'Десятые', sub: '2010–2019', q: { from_year: '2010', to_year: '2019' } },
    { id: 'old', label: 'Классика', sub: 'до 2010', q: { to_year: '2009' } },
    { id: 'any', label: 'Неважно', q: {} },
  ] },
];

/** Квиз «что посмотреть»: три вопроса — и подборка из каталога, лучшие по оценкам. */
export default function Quiz() {
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<Opt[]>([]);
  const [items, setItems] = useState<AnimeCard[] | null>(null);
  const [err, setErr] = useState('');
  const [offset, setOffset] = useState(0);
  const query = (opts: Opt[], off: number) => {
    const p = new URLSearchParams({ sort: 'top', limit: '12', offset: String(off), min_rating: '7' });
    for (const o of opts) for (const [k, v] of Object.entries(o.q)) for (const x of [v].flat()) p.append(k, x);
    if (user) p.set('hide_watched', '1');
    return p;
  };
  const load = async (opts: Opt[], off: number) => {
    setErr(''); setItems(null);
    try {
      let r = (await api.get<{ items: AnimeCard[] }>('/api/anime/catalog?' + query(opts, off))).items;
      if (!r.length && off === 0) { // слишком строго — убираем ограничение по рейтингу
        const p = query(opts, 0); p.delete('min_rating');
        r = (await api.get<{ items: AnimeCard[] }>('/api/anime/catalog?' + p)).items;
      }
      setItems(r); setOffset(off);
    } catch (e: any) { setErr(e.message); setItems([]); }
  };
  const choose = (o: Opt) => {
    const next = [...picked.slice(0, step), o];
    setPicked(next);
    if (step + 1 < STEPS.length) setStep(step + 1);
    else { setStep(STEPS.length); void load(next, 0); }
  };
  const restart = () => { setStep(0); setPicked([]); setItems(null); };
  const swipeQs = (() => { const p = query(picked, 0); p.delete('limit'); p.delete('offset'); return p.toString(); })();
  const done = step >= STEPS.length;
  return (
    <main className="wrap col quiz" style={{ gap: 20, paddingBottom: 64 }}>
      <PageHead title="Что посмотреть?" side={<Link to="/swipe" className="btn ghost sm"><I.layers size={15} />Режим свайпов</Link>} />
      {!done ? (
        <section className="quiz-card card pad">
          <div className="quiz-progress" aria-hidden="true">{STEPS.map((s, i) => <i key={s.key} className={i <= step ? 'on' : ''} />)}</div>
          <span className="faint" style={{ fontSize: 13 }}>Вопрос {step + 1} из {STEPS.length}</span>
          <h2 className="h2" style={{ margin: 0 }}>{STEPS[step].title}</h2>
          <div className="quiz-opts">
            {STEPS[step].opts.map((o) => (
              <button key={o.id} className={'quiz-opt' + (picked[step]?.id === o.id ? ' on' : '')} onClick={() => choose(o)}>
                <b>{o.label}</b>{o.sub ? <span>{o.sub}</span> : null}
              </button>
            ))}
          </div>
          {step > 0 ? <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setStep(step - 1)}><I.left size={14} />Назад</button> : null}
        </section>
      ) : (
        <>
          <div className="row quiz-summary">
            {picked.map((o) => <span key={o.id} className="chip">{o.label}</span>)}
            <span className="grow" />
            <button className="btn ghost sm" onClick={restart}><I.refresh size={14} />Заново</button>
            <Link className="btn ghost sm" to={'/swipe?' + swipeQs}><I.layers size={14} />Свайпать эти</Link>
          </div>
          {err ? <ErrorBox text={err} retry={() => load(picked, offset)} /> : null}
          {!items ? <Skeleton h={320} r={14} /> : items.length ? (
            <>
              <div className="grid6">{items.map((a) => <PCard key={a.id} to={'/anime/' + a.url} poster={a.poster} title={a.title} meta={[a.kind, a.year].filter(Boolean).join(' · ')} badge={a.rating ? <span className="x-rating row" style={{ gap: 4 }}><I.star size={12} style={{ color: 'var(--yellow)' }} />{a.rating.toFixed(1)}</span> : null} />)}</div>
              {items.length >= 12 ? <button className="btn ghost" style={{ alignSelf: 'center' }} onClick={() => load(picked, offset + 12)}>Другие варианты</button> : null}
            </>
          ) : <div className="c2-empty"><I.search size={26} /><b>Ничего не нашлось</b><span>Попробуй ответить иначе — например, «Неважно» на последний вопрос.</span><button className="btn primary sm" style={{ marginTop: 8 }} onClick={restart}>Пройти заново</button></div>}
        </>
      )}
    </main>
  );
}
