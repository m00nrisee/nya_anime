// Редактор главной: какие блоки показывать и в каком порядке. Используется в настройках и в окне на главной.
import { useRef, useState, type ReactNode } from 'react';
import { I } from './ui';
import { setPrefs, usePrefs } from '../lib/prefs';
import { DEFAULT_HOME, HOME_BLOCKS, type HomeBlock } from '../../shared/uiPrefs';

/** Иконки блоков главной — одни и те же в настройках и в окне «Настроить главную». */
export const HOME_ICON: Record<HomeBlock, ReactNode> = {
  ongoing: <I.flame size={16} />, schedule: <I.calendar size={16} />, news: <I.megaphone size={16} />, planned: <I.bookmark size={16} />,
  top: <I.trophy size={16} />, continue: <I.play size={16} />, personal: <I.sparkle size={16} />, friends: <I.users size={16} />,
  announces: <I.clock size={16} />, season: <I.chart size={16} />, charweek: <I.medal size={16} />, challenges: <I.target size={16} />, reviews: <I.pen size={16} />,
};

/** Блоки главной: что показывать и в каком порядке, плюс каталог блоков, которые можно добавить. */
export function HomeEditor() {
  const p = usePrefs();
  const [drag, setDrag] = useState<HomeBlock | null>(null);
  const [over, setOver] = useState<HomeBlock | null>(null);
  const live = useRef<HTMLSpanElement>(null);
  const info = (id: HomeBlock) => HOME_BLOCKS.find((b) => b.id === id)!;
  const say = (t: string) => { if (live.current) live.current.textContent = t; };
  const move = (id: HomeBlock, to: number) => {
    const o = p.home.filter((x) => x !== id);
    o.splice(Math.max(0, Math.min(o.length, to)), 0, id);
    setPrefs({ home: o });
    say(`«${info(id).label}» — место ${o.indexOf(id) + 1} из ${o.length}`);
  };
  const remove = (id: HomeBlock) => { setPrefs({ home: p.home.filter((x) => x !== id) }); say(`«${info(id).label}» убран с главной`); };
  const add = (id: HomeBlock) => { setPrefs({ home: [...p.home, id] }); say(`«${info(id).label}» добавлен в конец главной`); };
  const rest = HOME_BLOCKS.filter((b) => !p.home.includes(b.id));
  const isDefault = p.home.join() === DEFAULT_HOME.join();
  return (
    <div className="col" style={{ gap: 14 }}>
      <ol className="bd-blocks" aria-label="Блоки на главной">
        <li className="bd-block fixed"><span className="bd-grip" aria-hidden="true"><I.lock size={14} /></span><b>Смотрю сейчас</b><span className="faint" style={{ fontSize: 12 }}>всегда сверху</span></li>
        {p.home.map((id, i) => (
          <li key={id} className={'bd-block' + (drag === id ? ' dragging' : '') + (over === id && drag && drag !== id ? ' over' : '')}
            draggable onDragStart={(e) => { setDrag(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); }}
            onDragOver={(e) => { e.preventDefault(); if (over !== id) setOver(id); }}
            onDragEnd={() => { setDrag(null); setOver(null); }}
            onDrop={(e) => { e.preventDefault(); if (drag && drag !== id) move(drag, p.home.indexOf(id)); setDrag(null); setOver(null); }}>
            <span className="bd-grip" aria-hidden="true"><I.drag size={16} /></span>
            <span className="bd-ico" aria-hidden="true">{HOME_ICON[id]}</span>
            <b className="grow ellipsis">{info(id).label}</b>
            <button type="button" className="c2-act icon" aria-label={`Выше: ${info(id).label}`} disabled={i === 0} onClick={() => move(id, i - 1)}><I.up size={15} /></button>
            <button type="button" className="c2-act icon" aria-label={`Ниже: ${info(id).label}`} disabled={i === p.home.length - 1} onClick={() => move(id, i + 1)}><I.down size={15} /></button>
            <button type="button" className="c2-act icon" aria-label={`Убрать: ${info(id).label}`} title="Убрать с главной" onClick={() => remove(id)}><I.x size={14} /></button>
          </li>
        ))}
        {!p.home.length ? <li className="bd-empty faint">На главной только «Смотрю сейчас». Добавь блоки ниже.</li> : null}
      </ol>
      {rest.length ? (
        <div className="col" style={{ gap: 8 }}>
          <span className="set-label">Добавить блок</span>
          <div className="bd-add">
            {rest.map((b) => (
              <button key={b.id} type="button" className="bd-add-item" onClick={() => add(b.id)} aria-label={`Добавить на главную: ${b.label}`}>
                <span className="bd-ico" aria-hidden="true">{HOME_ICON[b.id]}</span>
                <span className="col grow" style={{ gap: 1, minWidth: 0, textAlign: 'left' }}><b>{b.label}</b><span className="faint">{b.hint}</span></span>
                <I.plus size={15} />
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <span ref={live} className="sr-only" aria-live="polite" />
      {!isDefault ? (
        <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => { setPrefs({ home: [...DEFAULT_HOME] }); say('Главная как по умолчанию'); }}><I.undo size={14} />Как по умолчанию</button>
      ) : null}
    </div>
  );
}

