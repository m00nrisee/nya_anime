// Знакомство для новых пользователей: перенос списка → отметить просмотренное → уведомления → дальше.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { I, Poster, Skeleton, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { plural } from '../lib/format';
import { setWelcome } from '../lib/welcome';
import './welcome.css';


type Item = { id: number; url: string; title: string; poster: string | null; year: number | null; mine?: unknown };
const STEPS = ['Список', 'Что смотрел(а)', 'Уведомления', 'Готово'];

function Watched({ onCount }: { onCount: (n: number) => void }) {
  const toast = useToast();
  const [items, setItems] = useState<Item[] | null>(null);
  const [marked, setMarked] = useState<Record<number, boolean>>({});
  useEffect(() => {
    api.get<{ items: Item[] }>('/api/anime/catalog?sort=popular&limit=24').then((r) => setItems(r.items)).catch(() => setItems([]));
  }, []);
  const n = Object.values(marked).filter(Boolean).length;
  useEffect(() => onCount(n), [n, onCount]);
  const toggle = async (a: Item) => {
    const on = !marked[a.id];
    setMarked((m) => ({ ...m, [a.id]: on }));
    try {
      if (on) await api.put('/api/entries/' + a.id, { status: 'completed' });
      else await api.del('/api/entries/' + a.id);
    } catch (e: any) { setMarked((m) => ({ ...m, [a.id]: !on })); toast(e.message); }
  };
  if (!items) return <div className="wl-grid">{Array.from({ length: 12 }, (_, i) => <Skeleton key={i} h={180} r={12} />)}</div>;
  if (!items.length) return <p className="muted">Каталог сейчас не ответил — этот шаг можно пропустить.</p>;
  return (
    <div className="wl-grid">
      {items.map((a) => (
        <button key={a.id} type="button" className={'wl-card' + (marked[a.id] ? ' on' : '')} aria-pressed={!!marked[a.id]} onClick={() => void toggle(a)}>
          <Poster src={a.poster} alt="" className="wl-poster" />
          {marked[a.id] ? <span className="wl-check" aria-hidden="true"><I.check size={18} /></span> : null}
          <span className="wl-title">{a.title}</span>
        </button>
      ))}
    </div>
  );
}

export default function Welcome() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [count, setCount] = useState(0);
  const finish = (to = '/') => { setWelcome('done'); nav(to); };
  useEffect(() => { window.scrollTo(0, 0); }, [step]);
  const name = user?.name || user?.login || '';
  return (
    <main className="wrap page welcome">
      <ol className="wl-steps" aria-label="Шаги знакомства">
        {STEPS.map((s, i) => <li key={s} className={i === step ? 'cur' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}><span>{i < step ? <I.check size={12} /> : i + 1}</span>{s}</li>)}
      </ol>

      {step === 0 ? (
        <section className="wl-panel">
          <h1>Привет{name ? `, ${name}` : ''}! Начнём со списка</h1>
          <p className="muted">Если ты уже отмечаешь аниме на другом сайте — перенеси список за минуту. Пароль не нужен, только ник.</p>
          <div className="wl-choices">
            <Link className="wl-choice" to="/import"><b>Shikimori, MyAnimeList или AniList</b><span>Перенести по нику</span></Link>
            <Link className="wl-choice" to="/import?tab=file"><b>Файл экспорта</b><span>XML с MAL или Shikimori</span></Link>
            <button className="wl-choice" onClick={() => setStep(1)}><b>Начать с нуля</b><span>Отмечу сам(а) на следующем шаге</span></button>
          </div>
          <p className="faint" style={{ fontSize: 13 }}>Перенос откроется в новом разделе — сюда можно вернуться по адресу /welcome.</p>
        </section>
      ) : null}

      {step === 1 ? (
        <section className="wl-panel">
          <h1>Что из популярного ты уже видел(а)?</h1>
          <p className="muted">Нажми на постеры — они попадут в «Просмотрено». По ним подберём рекомендации и посчитаем статистику.</p>
          <Watched onCount={setCount} />
          <div className="wl-actions">
            <button className="btn ghost" onClick={() => setStep(0)}><I.left size={15} />Назад</button>
            <span className="grow faint">{count ? `Отмечено ${count} ${plural(count, 'тайтл', 'тайтла', 'тайтлов')}` : 'Можно пропустить'}</span>
            <button className="btn primary" onClick={() => setStep(2)}>Дальше<I.right size={15} /></button>
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="wl-panel">
          <h1>Не пропускай новые серии</h1>
          <p className="muted">Когда выходит серия того, что ты смотришь, придёт уведомление. Выбери, куда.</p>
          <div className="wl-choices">
            <Link className="wl-choice" to="/settings#s-tg"><b>Telegram</b><span>Бот пришлёт серию и кнопку «+1»</span></Link>
            <Link className="wl-choice" to="/settings#s-notify"><b>На сайте и по почте</b><span>Тихие часы, сводки, что присылать</span></Link>
          </div>
          <div className="wl-actions">
            <button className="btn ghost" onClick={() => setStep(1)}><I.left size={15} />Назад</button>
            <span className="grow" />
            <button className="btn primary" onClick={() => setStep(3)}>Дальше<I.right size={15} /></button>
          </div>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="wl-panel">
          <h1>Готово! Что дальше?</h1>
          <p className="muted">Несколько способов найти, что посмотреть. Нажми <kbd>?</kbd> в любой момент — покажем горячие клавиши.</p>
          <div className="wl-choices">
            <button className="wl-choice" onClick={() => finish('/quiz')}><b>Квиз</b><span>Пара вопросов — и подборка под настроение</span></button>
            <button className="wl-choice" onClick={() => finish('/swipe')}><b>Подбор карточками</b><span>Влево — не моё, вправо — в планы</span></button>
            <button className="wl-choice" onClick={() => finish('/season')}><b>Гид по сезону</b><span>Что выходит сейчас</span></button>
            <button className="wl-choice" onClick={() => finish('/profile')}><b>Профиль</b><span>Псевдоним, аватар — чтобы общаться</span></button>
          </div>
          <div className="wl-actions"><span className="grow" /><button className="btn primary" onClick={() => finish('/')}>На главную</button></div>
        </section>
      ) : null}

      {step < 3 ? <button className="link wl-skip" onClick={() => finish('/')}>Пропустить знакомство</button> : null}
    </main>
  );
}
