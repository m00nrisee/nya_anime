import { HISTORY_TABS, PageHead, SectionNav, TabLinks } from '../components/layout';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { WrappedResult, WrappedTitle } from '../../shared/personal';
import { api } from '../lib/api';
import { I, Poster, ErrorBox, Skeleton, useLoad, useToast } from '../components/ui';
import { MONTH_GEN, plural, tash } from '../lib/format';
import '../components/personal.css';
import { ShareButton } from '../components/ShareCard';
import { Select } from '../components/ds';

const MONTHS = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
const MONTH_FULL = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const WEEKDAY = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
const num = (n: number) => n.toLocaleString('ru-RU');
const dayText = (d: string) => { const [, m, day] = d.split('-').map(Number); return `${day} ${MONTH_GEN[m - 1]}`; };
const sers = (n: number) => `${num(n)} ${plural(n, 'серия', 'серии', 'серий')}`;

/** Итоги года: история из ярких слайдов, а не таблица статистики. */
export default function Wrapped() {
  const current = tash(Math.floor(Date.now() / 1000)).getUTCFullYear();
  const [year, setYear] = useState(current);
  const r = useLoad(() => api.get<WrappedResult>('/api/personal/wrapped?year=' + year), [year]);
  const data = r.data?.year === year ? r.data : null;
  return (
    <main className="wrap col" style={{ gap: 20, paddingBottom: 64 }}>
      <PageHead title="История" side={<><TabLinks label="История" tabs={HISTORY_TABS} /><Select<number> label="Год" size="sm" value={year} onChange={setYear} options={Array.from({ length: current - 1999 }, (_, i) => ({ value: current - i, label: String(current - i) }))} /></>} />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!data && r.loading ? <Skeleton h={420} r={28} /> : null}
      {data && !data.episodes ? <div className="empty dashed">За {year} год ещё нет просмотров. Отмечай серии в трекере — и здесь соберётся твой год.</div> : null}
      {data && data.episodes ? <Story d={data} /> : null}
    </main>
  );
}

function Story({ d }: { d: WrappedResult }) {
  const toast = useToast();
  const hours = Math.round(d.minutes / 60);
  const top = d.top ?? [];
  const main = top[0] ?? d.favorite;
  const peak = d.months.reduce((m, x) => (x.episodes > m.episodes ? x : m), d.months[0]);
  const max = Math.max(1, ...d.months.map((m) => m.episodes));
  const share = async () => {
    const text = [`Мой ${d.year} в аниме — Nya Anime`, d.persona ? `Я — ${d.persona.title}` : '', `${sers(d.episodes)} · ${num(hours)} ч · ${d.titles} тайтлов`, main?.title ? `Главный тайтл года: ${main.title}` : '', d.genres[0] ? `Жанр года: ${d.genres[0].name}` : '', location.origin].filter(Boolean).join('\n');
    try { await navigator.clipboard.writeText(text); toast('Итоги скопированы — вставь в пост или сообщение'); } catch { toast('Не удалось скопировать'); }
  };
  const nav = [
    { id: 'w-intro', label: 'Год' },
    { id: 'w-time', label: 'Время' },
    ...(main ? [{ id: 'w-top', label: 'Тайтлы' }] : []),
    ...(d.genres.length ? [{ id: 'w-genres', label: 'Жанры' }] : []),
    { id: 'w-records', label: 'Рекорды' },
    { id: 'w-map', label: 'Карта года' },
  ];
  const days = Math.round(hours / 24);
  const records = [
    d.bestDay ? ['Рекорд за день', sers(d.bestDay.episodes), dayText(d.bestDay.day), 'r1'] : null,
    d.streak ? ['Дней подряд', String(d.streak), 'без единого пропуска', 'r2'] : null,
    ['Тайтлов', String(d.titles), d.completed ? `досмотрено: ${d.completed}` : 'начато за год', 'r3'],
    d.night ? ['После полуночи', sers(d.night), 'с 00:00 до 05:00', 'r4'] : null,
    d.weekday !== null && d.weekday !== undefined ? ['Любимый день', WEEKDAY[d.weekday], 'смотришь чаще всего', 'r5'] : null,
    d.averageScore ? ['Средняя оценка', String(d.averageScore), 'по тайтлам года', 'r6'] : null,
    d.skippedFillers ? ['Мимо филлеров', String(d.skippedFillers), `сэкономлено ≈ ${Math.round((d.skippedFillers * 24) / 60)} ч`, 'r2'] : null,
  ].filter((x): x is string[] => !!x);
  return (
    <>
      <SectionNav items={nav} side={<div className="row" style={{ gap: 8 }}><ShareButton kind="wrapped" year={d.year} persona={d.persona?.title ?? null} main={main?.title ?? null} genre={d.genres[0]?.name ?? null}
        posters={(top.length ? top : main ? [main] : []).filter((t) => t.poster).slice(0, 5).map((t) => t.poster)}
        stats={[{ label: plural(d.episodes, 'серия', 'серии', 'серий'), value: num(d.episodes) }, { label: 'часов', value: num(hours) }, { label: plural(d.titles, 'тайтл', 'тайтла', 'тайтлов'), value: num(d.titles) }, { label: 'досмотрено', value: num(d.completed) }]} />
        <button className="btn primary sm" onClick={share}><I.copy size={14} />Текстом</button></div>} />

      <section id="w-intro" className="anchor w-slide w-intro">
        <div className="w-collage" aria-hidden="true">{top.filter((t) => t.poster).slice(0, 5).map((t) => <img key={t.animeId} src={t.poster!} alt="" />)}</div>
        <div className="w-intro-in">
          <span className="w-kicker">Nya Anime · итоги</span>
          <h2 className="w-year">{d.year}</h2>
          {d.persona ? (
            <>
              <span className="w-kicker" style={{ marginTop: 22 }}>Твой тип зрителя</span>
              <div className="w-persona">{d.persona.title}</div>
              <p className="w-lead">{d.persona.text}</p>
            </>
          ) : null}
        </div>
      </section>

      <section id="w-time" className="anchor w-slide w-time">
        <span className="w-kicker">Ты провёл за аниме</span>
        <div className="w-huge">{num(hours)}<small>{plural(hours, 'час', 'часа', 'часов')}</small></div>
        <p className="w-lead">Это {sers(d.episodes)}{days >= 1 ? <> — почти <b>{days} {plural(days, 'сутки', 'суток', 'суток')}</b> без перерыва</> : null}. Дней с просмотром: {d.activeDays}.</p>
        <div className="w-months">
          {d.months.map((m) => (
            <div key={m.month} className={m === peak && m.episodes ? 'peak' : undefined}>
              <i style={{ height: m.episodes ? Math.max(6, (m.episodes / max) * 140) : 3 }} title={sers(m.episodes)} />
              <span>{MONTHS[m.month - 1]}</span>
            </div>
          ))}
        </div>
        {peak.episodes ? <p className="w-note">Самый насыщенный месяц — <b>{MONTH_FULL[peak.month - 1]}</b>: {sers(peak.episodes)}.</p> : null}
      </section>

      {main ? (
        <section id="w-top" className="anchor w-slide w-top">
          <div className="col" style={{ gap: 14 }}>
            <span className="w-kicker">Главный тайтл года</span>
            <Link to={main.url ? '/anime/' + main.url : '#'} className="w-top-hero">
              <Poster src={main.poster} alt="" />
              <div className="col" style={{ gap: 8 }}>
                <b>{main.title ?? 'Тайтл'}</b>
                <span>{sers(main.episodes)} · {num(Math.round(main.minutes / 60))} ч</span>
              </div>
            </Link>
          </div>
          {top.length > 1 ? (
            <ol className="w-top-list">
              {top.slice(1).map((t: WrappedTitle, i) => (
                <li key={t.animeId}>
                  <span className="w-rank">{i + 2}</span>
                  <Poster src={t.poster} alt="" style={{ width: 46, borderRadius: 8, flexShrink: 0 }} />
                  <Link to={'/anime/' + t.url} className="grow">{t.title}</Link>
                  <span className="w-dim">{sers(t.episodes)}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}

      {d.genres.length ? (
        <section id="w-genres" className="anchor w-slide w-genres">
          <span className="w-kicker">Жанр года</span>
          <div className="w-big">{d.genres[0].name}</div>
          <div className="w-genre-cloud">
            {d.genres.slice(1, 8).map((g, i) => <span key={g.name} style={{ fontSize: Math.max(15, 30 - i * 3), opacity: 1 - i * 0.09 }}>{g.name}<sup>{g.count}</sup></span>)}
          </div>
        </section>
      ) : null}

      <section id="w-records" className="anchor col" style={{ gap: 12 }}>
        <h2 className="h2">Рекорды года</h2>
        <div className="w-records">
          {records.map(([k, v, s, c]) => <div key={k} className={'w-rec ' + c}><span>{k}</span><b>{v}</b><small>{s}</small></div>)}
        </div>
      </section>

      <section id="w-map" className="anchor col" style={{ gap: 12 }}>
        <h2 className="h2">Карта года</h2>
        <YearMap d={d} />
      </section>
    </>
  );
}

function YearMap({ d }: { d: WrappedResult }) {
  const dayMap = new Map(d.days.map((x) => [x.day, x.episodes]));
  const start = Date.UTC(d.year, 0, 1), end = Date.UTC(d.year + 1, 0, 1);
  const padding = (new Date(start).getUTCDay() + 6) % 7;
  const days = Array.from({ length: (end - start) / 86400000 }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10));
  const lvl = (n: number) => (n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 12 ? 3 : 4);
  return (
    <div className="card" style={{ padding: 18, overflowX: 'auto' }}>
      <div className="w-heat" role="img" aria-label={d.activeDays + ' дней с просмотром'}>
        {Array.from({ length: padding }, (_, i) => <span key={'p' + i} />)}
        {days.map((day) => { const n = dayMap.get(day) ?? 0; return <i key={day} className={'l' + lvl(n)} title={`${dayText(day)}: ${n}`} />; })}
      </div>
    </div>
  );
}
