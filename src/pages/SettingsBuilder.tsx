// Конструктор оформления: форма, кнопки, карточки, шрифт, свой цвет и порядок блоков главной.
// Все варианты — из заранее заданного списка: никакого своего CSS или HTML, это безопасно для всех.
import { type ReactNode } from 'react';
import { I } from '../components/ui';
import { setPrefs, usePrefs } from '../lib/prefs';
import { DEFAULT_UI, accentMain, type BtnShape, type BtnStyle, type CardStyle, type Radius, type Typeface } from '../../shared/uiPrefs';
import { SetCard } from './SettingsCard';
import { HomeEditor } from '../components/HomeEditor';

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { v: T; label: string; prev?: ReactNode }[]; onPick: (v: T) => void }) {
  return (
    <div className="bd-row">
      <span className="bd-label">{label}</span>
      <div className="bd-opts" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={value === o.v} className="bd-opt" onClick={() => onPick(o.v)}>
            {o.prev ? <span className="bd-prev" aria-hidden="true">{o.prev}</span> : null}
            <span>{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const RADII: { v: Radius; label: string; r: number }[] = [{ v: 'sharp', label: 'Строгие', r: 3 }, { v: 'soft', label: 'Мягкие', r: 10 }, { v: 'round', label: 'Круглые', r: 16 }];
const SHAPES: { v: BtnShape; label: string; r: number }[] = [{ v: 'pill', label: 'Капсула', r: 99 }, { v: 'rounded', label: 'Скруглённые', r: 6 }, { v: 'square', label: 'Прямые', r: 2 }];
const STYLES: { v: BtnStyle; label: string }[] = [{ v: 'gradient', label: 'Градиент' }, { v: 'solid', label: 'Заливка' }, { v: 'outline', label: 'Контур' }];
const CARDS: { v: CardStyle; label: string }[] = [{ v: 'soft', label: 'Мягкие' }, { v: 'solid', label: 'Плотные' }, { v: 'outline', label: 'Контур' }, { v: 'glass', label: 'Стекло' }];
const FACES: { v: Typeface; label: string; css: string }[] = [
  { v: 'sans', label: 'Обычный', css: 'Onest, system-ui, sans-serif' },
  { v: 'rounded', label: 'Округлый', css: "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', system-ui, sans-serif" },
  { v: 'serif', label: 'С засечками', css: "'Iowan Old Style', 'Palatino Linotype', Georgia, serif" },
  { v: 'mono', label: 'Моно', css: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" },
];
const SUGGESTED = ['#ff5a6e', '#7c5cff', '#2f9bff', '#12b886', '#f08c00', '#e64980', '#a3e635', '#22d3ee'];

/** Внешний вид элементов: форма, кнопки, карточки, шрифт, свой цвет. */
export function BuilderSettings() {
  const p = usePrefs();
  const main = accentMain(p);
  const changed = (['accentHex', 'radius', 'btnShape', 'btnStyle', 'cards', 'typeface'] as const).some((k) => p[k] !== DEFAULT_UI[k]);
  return (
    <SetCard title="Конструктор" sub="Собери свой вид сайта — меняется сразу, сохраняется в аккаунте" icon={<I.layers size={18} />}>
      <div className="bd-preview" aria-label="Пример">
        <div className="bd-card">
          <span className="bd-poster" />
          <div className="col" style={{ gap: 6, minWidth: 0 }}>
            <b>Пример карточки</b>
            <span className="muted" style={{ fontSize: 13 }}>Так будут выглядеть блоки, кнопки и текст</span>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn primary sm" tabIndex={-1}><I.play size={13} />Смотреть</button>
              <button type="button" className="btn ghost sm" tabIndex={-1}>В планы</button>
              <span className="chip">Сёнэн</span>
            </div>
          </div>
        </div>
      </div>

      <div className="bd-row">
        <span className="bd-label">Свой цвет</span>
        <div className="bd-opts">
          {SUGGESTED.map((c) => (
            <button key={c} type="button" className="ap-swatch sm" aria-label={'Цвет ' + c} aria-pressed={p.accentHex === c} style={{ background: c }} onClick={() => setPrefs({ accentHex: c })}>
              {p.accentHex === c ? <I.check size={14} /> : null}
            </button>
          ))}
          <label className="bd-color" title="Любой цвет">
            <input type="color" value={main} onChange={(e) => setPrefs({ accentHex: e.target.value })} aria-label="Выбрать любой цвет" />
            <span>Любой</span>
          </label>
          {p.accentHex ? <button type="button" className="btn ghost xs" onClick={() => setPrefs({ accentHex: '' })}>Вернуть готовый</button> : null}
        </div>
      </div>

      <Choice label="Углы блоков" value={p.radius} onPick={(radius) => setPrefs({ radius })}
        options={RADII.map((o) => ({ ...o, prev: <span className="bd-shape" style={{ borderRadius: o.r }} /> }))} />
      <Choice label="Форма кнопок" value={p.btnShape} onPick={(btnShape) => setPrefs({ btnShape })}
        options={SHAPES.map((o) => ({ ...o, prev: <span className="bd-btn" style={{ borderRadius: o.r }} /> }))} />
      <Choice label="Главные кнопки" value={p.btnStyle} onPick={(btnStyle) => setPrefs({ btnStyle })}
        options={STYLES.map((o) => ({ ...o, prev: <span className={'bd-btn s-' + o.v} /> }))} />
      <Choice label="Карточки" value={p.cards} onPick={(cards) => setPrefs({ cards })}
        options={CARDS.map((o) => ({ ...o, prev: <span className={'bd-shape c-' + o.v} /> }))} />
      <Choice label="Шрифт" value={p.typeface} onPick={(typeface) => setPrefs({ typeface })}
        options={FACES.map((o) => ({ ...o, prev: <span className="bd-face" style={{ fontFamily: o.css }}>Аа</span> }))} />

      {changed ? (
        <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }}
          onClick={() => setPrefs({ accentHex: '', radius: DEFAULT_UI.radius, btnShape: DEFAULT_UI.btnShape, btnStyle: DEFAULT_UI.btnStyle, cards: DEFAULT_UI.cards, typeface: DEFAULT_UI.typeface })}>
          <I.undo size={14} />Сбросить конструктор
        </button>
      ) : null}
    </SetCard>
  );
}

export function HomeBlocksSettings() {
  return (
    <SetCard title="Главная страница" sub="Добавляй блоки, убирай лишние и перетаскивай в нужном порядке" icon={<I.grid size={18} />}>
      <HomeEditor />
    </SetCard>
  );
}
