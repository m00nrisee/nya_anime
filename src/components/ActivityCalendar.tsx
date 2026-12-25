// «Активность» в профиле: календарь по дням за полгода или год. Цвет клетки — сколько времени реально смотрел (отметки времени не дают),
// карточка дня (наведение, фокус или нажатие) — дата словами, время, серии и тайтлы.
import { useMemo, useState } from 'react';
import type { ActivityDay } from '../../shared/community';
import { dayWords, plural, WEEKDAY } from '../lib/format';
import { shiftDay, todayTashkent } from '../lib/platform';
import { I } from './ui';

const MON = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** 310 → «5 ч 10 мин», 48 → «48 мин». */
export const fmtMin = (m: number) => {
  const h = Math.floor(m / 60), r = Math.round(m % 60);
  return h ? `${h}\u00a0ч${r ? `\u00a0${r}\u00a0мин` : ''}` : `${r}\u00a0мин`;
};
const level = (min: number) => (min <= 0 ? 0 : min < 45 ? 1 : min < 90 ? 2 : min < 180 ? 3 : 4);
const weekday = (day: string) => WEEKDAY[new Date(day + 'T00:00:00Z').getUTCDay()].toLowerCase();
const eps = (n: number) => `${n} ${plural(n, 'серия', 'серии', 'серий')}`;

/** Время и число отметок; чего нет, то не пишем. */
const sum = (a: { n: number; min: number }) => [a.min ? fmtMin(a.min) : '', a.n ? `отмечено: ${eps(a.n)}` : ''].filter(Boolean);

export function ActivityCalendar({ days }: { days: Record<string, ActivityDay> }) {
  const [weeks, setWeeks] = useState<26 | 53>(26);
  const [pick, setPick] = useState<string | null>(null);
  const today = todayTashkent();

  const v = useMemo(() => {
    const wd = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
    const start = shiftDay(today, -((weeks - 1) * 7 + wd));
    const cells: { d: string; col: number; row: number; a: ActivityDay | null }[] = [];
    const months: string[] = [];
    let min = 0, n = 0, best: { d: string; min: number } | null = null;
    for (let i = 0, d = start; d <= today; i++, d = shiftDay(d, 1)) {
      const col = Math.floor(i / 7), row = i % 7;
      if (row === 0) months.push(col === 0 || d.slice(5, 7) !== shiftDay(d, -7).slice(5, 7) ? MON[Number(d.slice(5, 7)) - 1] : '');
      const a = days[d] ?? null;
      cells.push({ d, col, row, a });
      if (a) { min += a.min; n += a.n; if (a.min > (best?.min ?? 0)) best = { d, min: a.min }; }
    }
    // Дни подряд: до сегодня, а если сегодня ещё не смотрел — до вчера
    let streak = 0;
    for (let d = days[today]?.min ? today : shiftDay(today, -1); days[d]?.min; d = shiftDay(d, -1)) streak++;
    return { cells, months, min, n, best, streak };
  }, [days, weeks, today]);

  const picked = pick ? v.cells.find((c) => c.d === pick) : null;
  const tipLeft = picked ? (picked.col + 0.5) / weeks : 0;

  return (
    <section className="col act" style={{ gap: 14 }}>
      <div className="act-head">
        <h2 className="h2">Активность</h2>
        <div className="seg" role="radiogroup" aria-label="Период">
          <button role="radio" aria-checked={weeks === 26} onClick={() => { setWeeks(26); setPick(null); }}>Полгода</button>
          <button role="radio" aria-checked={weeks === 53} onClick={() => { setWeeks(53); setPick(null); }}>Год</button>
        </div>
      </div>
      <div className="act-stats">
        <div><span className="act-ico" aria-hidden="true"><I.clock size={18} /></span><b>{fmtMin(v.min)}</b><span>{weeks === 26 ? 'смотрел за полгода' : 'смотрел за год'}</span></div>
        <div><span className="act-ico" aria-hidden="true"><I.play size={18} /></span><b>{eps(v.n)}</b><span>отмечено</span></div>
        <div><span className="act-ico" aria-hidden="true"><I.trophy size={18} /></span><b>{v.best ? fmtMin(v.best.min) : '—'}</b><span>{v.best ? `рекорд — ${dayWords(v.best.d)}` : 'рекорда пока нет'}</span></div>
        <div><span className="act-ico" aria-hidden="true"><I.flame size={18} /></span><b>{v.streak} {plural(v.streak, 'день', 'дня', 'дней')}</b><span>подряд без пропусков</span></div>
      </div>
      <div className="act-card card" onMouseLeave={() => setPick(null)}>
        <div className={'act-cal' + (weeks === 53 ? ' year' : '')} style={{ ['--weeks' as string]: weeks }}>
          {v.months.map((m, i) => m ? <span key={'m' + i} className={'act-m' + (MON.indexOf(m) % 2 ? ' odd' : '')} aria-hidden="true" style={{ gridColumn: i + 2 }}>{m}</span> : null)}
          {['пн', 'ср', 'пт', 'вс'].map((w, i) => <span key={w} className="act-w" aria-hidden="true" style={{ gridRow: i * 2 + 2 }}>{w}</span>)}
          {v.cells.map((c) => (
            <button key={c.d} type="button" className={'act-c l' + level(c.a?.min ?? 0) + (pick === c.d ? ' on' : '')} style={{ gridColumn: c.col + 2, gridRow: c.row + 2 }}
              aria-label={`${dayWords(c.d)}: ${c.a ? sum(c.a).join(', ') : 'не смотрел'}`}
              onMouseEnter={() => setPick(c.d)} onFocus={() => setPick(c.d)} onClick={() => setPick(pick === c.d ? null : c.d)} />
          ))}
          {picked ? (
            <div className={'act-tip' + (picked.row >= 4 ? ' up' : '')} role="status" style={{ ['--x' as string]: tipLeft, ['--row' as string]: picked.row }}>
              <b>{dayWords(picked.d)}, {weekday(picked.d)}</b>
              {picked.a ? (
                <>
                  <span className="act-tip-sum">{sum(picked.a).map((x, i) => i || !picked.a!.min ? <span key={x}>{x}</span> : <b key={x}>{x}</b>)}</span>
                  {picked.a.titles?.length ? <ul>{picked.a.titles.map((t) => <li key={t.title}>{t.title} — {sum(t).join(' · ')}</li>)}</ul> : null}
                  {picked.a.yummy ? <span className="faint act-tip-src">Перенесено из Yummy Anime</span> : null}
                </>
              ) : <span className="faint">Не смотрел</span>}
            </div>
          ) : null}
        </div>
        <div className="act-scale" aria-hidden="true">0{[0, 1, 2, 3, 4].map((l) => <i key={l} className={'l' + l} />)}3 ч+</div>
      </div>
    </section>
  );
}
