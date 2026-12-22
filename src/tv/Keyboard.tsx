// Экранная клавиатура для пульта: русская, латиница и цифры. Сетка, по которой ходят стрелками.
import { useState } from 'react';
import { I } from '../components/ui';

const LAYOUTS = {
  ru: ['абвгдеёжзий', 'клмнопрстуф', 'хцчшщъыьэюя'],
  en: ['abcdefghijk', 'lmnopqrstuv', 'wxyz-_.@'],
  num: ['1234567890', '-_.@!?:+'],
} as const;
type Lay = keyof typeof LAYOUTS;
const NEXT: Record<Lay, Lay> = { ru: 'en', en: 'num', num: 'ru' };
const NAME: Record<Lay, string> = { ru: 'АБВ', en: 'ABC', num: '123' };

export function Keyboard({ onKey, onErase, onClear, start = 'ru', layouts = ['ru', 'en', 'num'], upper, onDone, doneLabel }: {
  onKey: (ch: string) => void; onErase: () => void; onClear: () => void; start?: Lay; layouts?: Lay[]; upper?: boolean; onDone?: () => void; doneLabel?: string;
}) {
  const [lay, setLay] = useState<Lay>(start);
  const [caps, setCaps] = useState(false);
  const next = () => { let n = NEXT[lay]; while (!layouts.includes(n)) n = NEXT[n]; setLay(n); };
  const up = (ch: string) => (upper || caps ? ch.toUpperCase() : ch);
  return (
    <div className="tv-kb" role="group" aria-label="Клавиатура">
      {LAYOUTS[lay].map((row, i) => (
        <div key={lay + i} className="tv-kb-row" data-tv-row="">
          {Array.from(row).map((ch) => (
            <button key={ch} type="button" className="tv-key" data-tv="" onClick={() => onKey(up(ch))}>{up(ch)}</button>
          ))}
        </div>
      ))}
      <div className="tv-kb-row" data-tv-row="">
        {layouts.length > 1 ? <button type="button" className="tv-key wide" data-tv="" onClick={next} aria-label="Сменить раскладку">{NAME[NEXT[lay]]}</button> : null}
        {lay !== 'num' && !upper ? <button type="button" className={'tv-key' + (caps ? ' on' : '')} data-tv="" onClick={() => setCaps((c) => !c)} aria-label="Заглавные" aria-pressed={caps}><I.up size={26} /></button> : null}
        <button type="button" className="tv-key space" data-tv="" onClick={() => onKey(' ')} aria-label="Пробел">Пробел</button>
        <button type="button" className="tv-key" data-tv="" onClick={onErase} aria-label="Стереть"><I.left size={26} /></button>
        <button type="button" className="tv-key wide" data-tv="" onClick={onClear}>Очистить</button>
        {onDone ? <button type="button" className="tv-key wide go" data-tv="" onClick={onDone}>{doneLabel || 'Готово'}</button> : null}
      </div>
    </div>
  );
}
