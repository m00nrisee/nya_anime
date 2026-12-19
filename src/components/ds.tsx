// Дизайн-система Nya: свои компоненты вместо стандартных элементов браузера.
// Select, Checkbox, Toggle, RadioCards, DateField, подсказки (Tooltip) и окно подтверждения.
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as RKE, type ReactNode } from 'react';
import { I, Modal } from './ui';
import { t } from '../lib/i18n';
/** Строки переводим, остальное (разметку) оставляем как есть. */
const tx = (v: ReactNode) => (typeof v === 'string' ? t(v) : v);

// ---------- Закрытие по клику снаружи и Esc ----------
function useDismiss(open: boolean, refs: React.RefObject<HTMLElement | null>[], close: () => void) {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!refs.some((r) => r.current?.contains(e.target as Node))) close(); };
    document.addEventListener('pointerdown', down);
    return () => document.removeEventListener('pointerdown', down);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

/** Открывать вниз или вверх — смотря где больше места. */
function usePlacement(open: boolean, anchor: React.RefObject<HTMLElement | null>, want = 320) {
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    setUp(window.innerHeight - r.bottom < Math.min(want, 260) && r.top > window.innerHeight - r.bottom);
  }, [open, anchor, want]);
  return up;
}

// ---------- Select ----------
export interface Opt<T extends string | number> { value: T; label: ReactNode; text?: string; hint?: ReactNode; icon?: ReactNode; disabled?: boolean }

export function Select<T extends string | number>({ value, options, onChange, label, placeholder = 'Выбрать', size = 'md', search, disabled, className, style, block }: {
  value: T | null | undefined;
  options: Opt<T>[];
  onChange: (v: T) => void;
  /** Подпись для экранных дикторов (видимая подпись — снаружи). */
  label: string;
  placeholder?: string;
  size?: 'sm' | 'md';
  /** Поле поиска для длинных списков. */
  search?: boolean;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  /** Растянуть на всю ширину. */
  block?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ s: '', t: 0 });
  const id = useId();
  const up = usePlacement(open, btn);
  const textOf = (o: Opt<T>) => (o.text ?? (typeof o.label === 'string' ? o.label : String(o.value))).toLowerCase();
  const shown = useMemo(() => (q ? options.filter((o) => textOf(o).includes(q.toLowerCase())) : options), [q, options]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = options.find((o) => o.value === value);
  const close = (focus = true) => { setOpen(false); setQ(''); if (focus) btn.current?.focus(); };
  useDismiss(open, [btn, pop], () => close(false));
  useEffect(() => {
    if (!open) return;
    const i = Math.max(0, shown.findIndex((o) => o.value === value));
    setActive(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, q]);
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);
  const pick = (o: Opt<T> | undefined) => { if (!o || o.disabled) return; onChange(o.value); close(); };
  const move = (d: number) => {
    if (!shown.length) return;
    let i = active;
    for (let n = 0; n < shown.length; n++) { i = (i + d + shown.length) % shown.length; if (!shown[i].disabled) break; }
    setActive(i);
  };
  const onKey = (e: RKE) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) setOpen(true); else move(e.key === 'ArrowDown' ? 1 : -1); return; }
    if (!open && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setOpen(true); return; }
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' || (e.key === ' ' && !search)) { e.preventDefault(); pick(shown[active]); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(shown.length - 1); }
    else if (e.key === 'Tab') close(false);
    else if (!search && e.key.length === 1) {
      // Поиск по первым буквам
      const now = Date.now();
      typed.current = { s: (now - typed.current.t < 700 ? typed.current.s : '') + e.key.toLowerCase(), t: now };
      const i = shown.findIndex((o) => textOf(o).startsWith(typed.current.s));
      if (i >= 0) setActive(i);
    }
  };
  return (
    <div className={'sel' + (block ? ' block' : '') + (className ? ' ' + className : '')} style={style}>
      <button ref={btn} type="button" className={'sel-btn ' + size} disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={label}
        onClick={() => (open ? close() : setOpen(true))} onKeyDown={onKey}>
        {current?.icon ? <span className="sel-ico">{current.icon}</span> : null}
        <span className={'sel-val' + (current ? '' : ' ph')}>{current ? current.label : placeholder}</span>
        <I.chevron size={15} className={'sel-chev' + (open ? ' open' : '')} />
      </button>
      {open ? (
        <>
          <div className="sel-sheet-bg" aria-hidden="true" />
          <div ref={pop} className={'sel-pop' + (up ? ' up' : '')} onKeyDown={onKey}>
            {search ? (
              <label className="sel-search">
                <I.search size={15} />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск" aria-label="Поиск по списку" aria-controls={id} aria-activedescendant={shown[active] ? `${id}-${active}` : undefined} />
              </label>
            ) : null}
            <div ref={list} id={id} role="listbox" aria-label={label} tabIndex={search ? -1 : 0} className="sel-list" aria-activedescendant={shown[active] ? `${id}-${active}` : undefined}
              {...(!search ? { autoFocus: true } : {})}>
              {shown.map((o, i) => (
                <div key={String(o.value)} id={`${id}-${i}`} data-i={i} role="option" aria-selected={o.value === value} aria-disabled={o.disabled || undefined}
                  className={'sel-opt' + (i === active ? ' active' : '')} onPointerMove={() => setActive(i)} onClick={() => pick(o)}>
                  {o.icon ? <span className="sel-ico">{o.icon}</span> : null}
                  <span className="grow col" style={{ gap: 1 }}>
                    <span>{o.label}</span>
                    {o.hint ? <span className="sel-hint">{o.hint}</span> : null}
                  </span>
                  {o.value === value ? <I.check size={15} className="sel-check" /> : null}
                </div>
              ))}
              {!shown.length ? <div className="sel-empty">Ничего не найдено</div> : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

// ---------- Checkbox ----------
export function Checkbox({ checked, onChange, label, sub, disabled, className }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode; disabled?: boolean; className?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} disabled={disabled} className={'cbx' + (className ? ' ' + className : '')} onClick={() => onChange(!checked)}>
      <span className="cbx-box" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg></span>
      <span className="col" style={{ gap: 2, minWidth: 0 }}>
        <span className="cbx-label">{tx(label)}</span>
        {sub ? <span className="cbx-sub">{tx(sub)}</span> : null}
      </span>
    </button>
  );
}

// ---------- Toggle (переключатель) ----------
export function Toggle({ on, onChange, label, sub, disabled, compact }: { on: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode; disabled?: boolean; compact?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} className={'tgl' + (compact ? ' compact' : '')} onClick={() => onChange(!on)}>
      <span className="col" style={{ gap: 2, minWidth: 0, flex: 1 }}>
        <span className="tgl-label">{tx(label)}</span>
        {sub ? <span className="tgl-sub">{tx(sub)}</span> : null}
      </span>
      <span className={'switch' + (on ? ' on' : '')} aria-hidden="true" />
    </button>
  );
}

// ---------- RadioCards (выбор одного варианта карточками) ----------
export function RadioCards<T extends string>({ value, options, onChange, label, disabled, cols = 2 }: { value: T; options: { value: T; title: ReactNode; sub?: ReactNode; icon?: ReactNode }[]; onChange: (v: T) => void; label: string; disabled?: boolean; cols?: number }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: RKE, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + options.length) % options.length;
    onChange(options[n].value);
    refs.current[n]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className="rcards" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {options.map((o, i) => (
        <button key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} disabled={disabled}
          className="rcard" onClick={() => onChange(o.value)} onKeyDown={(e) => onKey(e, i)}>
          <span className="rcard-dot" aria-hidden="true" />
          {o.icon ? <span className="rcard-ico">{o.icon}</span> : null}
          <span className="col" style={{ gap: 2, minWidth: 0 }}>
            <span className="rcard-title">{o.title}</span>
            {o.sub ? <span className="rcard-sub">{o.sub}</span> : null}
          </span>
        </button>
      ))}
    </div>
  );
}

// ---------- Подсказки: вместо системных title ----------
/** Один слой на всё приложение: любой элемент с атрибутом title получает оформленную подсказку. */
export function TooltipLayer() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const cur = useRef<Element | null>(null);
  useEffect(() => {
    const take = (el: Element) => {
      const t = el.getAttribute('title');
      if (t) {
        el.setAttribute('data-tip', t);
        el.removeAttribute('title');
        // У кнопки без текста подсказка — единственное имя для экранного диктора
        if (!el.getAttribute('aria-label') && !(el.textContent || '').trim()) el.setAttribute('aria-label', t);
      }
      return el.getAttribute('data-tip');
    };
    const show = (el: Element) => {
      const text = take(el);
      if (!text) return;
      cur.current = el;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (cur.current !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const below = r.top < 48;
        setTip({ text, x: Math.min(window.innerWidth - 12, Math.max(12, r.left + r.width / 2)), y: below ? r.bottom + 8 : r.top - 8, below });
      }, 380);
    };
    const hide = () => { cur.current = null; window.clearTimeout(timer.current); setTip(null); };
    const over = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.('[title],[data-tip]');
      if (el && el !== cur.current) show(el);
      else if (!el && cur.current) hide();
    };
    const focus = (e: FocusEvent) => {
      const el = e.target as Element;
      if (el.matches?.(':focus-visible') && (el.hasAttribute('title') || el.hasAttribute('data-tip'))) show(el);
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', hide);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('keydown', hide);
    return () => {
      document.removeEventListener('pointerover', over);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', hide);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('keydown', hide);
    };
  }, []);
  if (!tip) return null;
  return <div className={'tip' + (tip.below ? ' below' : '')} role="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>;
}

// ---------- Подтверждение действия (вместо window.confirm) ----------
type ConfirmOpts = { title: string; text?: ReactNode; ok?: string; cancel?: string; danger?: boolean };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [q, setQ] = useState<(ConfirmOpts & { done: (v: boolean) => void }) | null>(null);
  const ask = useCallback((o: ConfirmOpts) => new Promise<boolean>((done) => setQ({ ...o, done })), []);
  const finish = (v: boolean) => { q?.done(v); setQ(null); };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      {q ? (
        <Modal onClose={() => finish(false)} label={q.title} size="sm">
          <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
            <span className={'confirm-ico' + (q.danger ? ' danger' : '')} aria-hidden="true">{q.danger ? <I.alert size={20} /> : <I.info size={20} />}</span>
            <div className="col" style={{ gap: 6, minWidth: 0 }}>
              <h2 className="h3" style={{ fontSize: 17 }}>{q.title}</h2>
              {q.text ? <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{q.text}</p> : null}
            </div>
          </div>
          <div className="row modal-actions">
            <button className="btn ghost" onClick={() => finish(false)}>{q.cancel ?? 'Отмена'}</button>
            <button className={'btn ' + (q.danger ? 'danger' : 'primary')} autoFocus onClick={() => finish(true)}>{q.ok ?? 'Продолжить'}</button>
          </div>
        </Modal>
      ) : null}
    </ConfirmCtx.Provider>
  );
}

// ---------- Выбор даты ----------
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

/** Дата YYYY-MM-DD: кнопка с понятной датой и календарь на месяц. */
export function DateField({ value, onChange, label, min, max }: { value: string; onChange: (v: string) => void; label: string; min?: string; max?: string }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => (value || new Date().toISOString().slice(0, 10)).slice(0, 7));
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const up = usePlacement(open, btn, 340);
  useDismiss(open, [btn, pop], () => setOpen(false));
  useEffect(() => { if (open) setView((value || new Date().toISOString().slice(0, 10)).slice(0, 7)); }, [open, value]);
  const [y, m] = view.split('-').map(Number);
  const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (d: number) => { const t = new Date(Date.UTC(y, m - 1 + d, 1)); setView(t.toISOString().slice(0, 7)); };
  const today = new Date().toISOString().slice(0, 10);
  const text = value ? `${Number(value.slice(8))} ${GEN[Number(value.slice(5, 7)) - 1]} ${value.slice(0, 4)}` : 'Выбрать дату';
  return (
    <div className="sel">
      <button ref={btn} type="button" className="sel-btn md" aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${text}`} onClick={() => setOpen(!open)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
        <I.calendar size={15} className="sel-ico" />
        <span className="sel-val">{text}</span>
      </button>
      {open ? (
        <>
          <div className="sel-sheet-bg" aria-hidden="true" />
          <div ref={pop} className={'sel-pop cal' + (up ? ' up' : '')} role="dialog" aria-label={label} onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } }}>
            <div className="cal-head">
              <button type="button" className="icon-btn sm" aria-label="Предыдущий месяц" onClick={() => shift(-1)}><I.left size={15} /></button>
              <b>{MONTHS[m - 1]} {y}</b>
              <button type="button" className="icon-btn sm" aria-label="Следующий месяц" onClick={() => shift(1)}><I.right size={15} /></button>
            </div>
            <div className="cal-grid" role="grid">
              {WD.map((w) => <span key={w} className="cal-wd" role="columnheader">{w}</span>)}
              {Array.from({ length: first }, (_, i) => <span key={'p' + i} />)}
              {Array.from({ length: days }, (_, i) => {
                const d = iso(y, m - 1, i + 1);
                const off = (min && d < min) || (max && d > max);
                return (
                  <button key={d} type="button" role="gridcell" disabled={!!off} aria-selected={d === value} className={'cal-day' + (d === today ? ' today' : '')}
                    onClick={() => { onChange(d); setOpen(false); btn.current?.focus(); }}>{i + 1}</button>
                );
              })}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

// ---------- Поле загрузки файла ----------
/** Кнопка выбора файла и перетаскивание: стандартное поле скрыто. */
export function FilePick({ accept, onFile, children, disabled, className }: { accept: string; onFile: (f: File) => void; children: ReactNode; disabled?: boolean; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  return (
    <div className={'drop' + (drag ? ' over' : '') + (className ? ' ' + className : '')}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f && !disabled) onFile(f); }}>
      <input ref={input} type="file" accept={accept} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
      <button type="button" className="drop-btn" disabled={disabled} onClick={() => input.current?.click()}>{children}</button>
    </div>
  );
}

// ---------- Окно фильтра ----------
/** Кнопка фильтра, по нажатию открывает над страницей окно с выбором (на телефоне — шторка снизу). */
export function FilterPop({ label, count, children, wide, onReset, icon }: {
  label: string;
  /** Сколько значений выбрано: показывается на кнопке. */
  count?: number;
  children: ReactNode;
  /** Широкое окно (жанры). */
  wide?: boolean;
  onReset?: () => void;
  icon?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [right, setRight] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const id = useId();
  useDismiss(open, [btn, pop], () => setOpen(false));
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = pop.current?.offsetWidth || (wide ? 680 : 320);
    setRight(r.left + w > window.innerWidth - 12);
  }, [open, wide]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);
  return (
    <div className="fpop">
      <button ref={btn} type="button" className={'fpop-btn' + (count ? ' on' : '')} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        {icon}{tx(label)}{count ? <span className="fpop-n">{count}</span> : null}
        <I.chevron size={14} className={'sel-chev' + (open ? ' open' : '')} />
      </button>
      {open ? (
        <>
          <div className="sel-sheet-bg" aria-hidden="true" onClick={() => setOpen(false)} />
          <div ref={pop} id={id} role="dialog" aria-label={tx(label) as string} className={'fpop-panel' + (wide ? ' wide' : '') + (right ? ' right' : '')}>
            <div className="fpop-head">
              <b>{tx(label)}</b>
              {onReset && count ? <button type="button" className="link" onClick={onReset}>{t('Сбросить')}</button> : null}
              <button type="button" className="icon-btn sm" aria-label={t('Закрыть')} onClick={() => setOpen(false)}><I.x size={15} /></button>
            </div>
            <div className="fpop-body">{children}</div>
            <div className="fpop-foot"><button type="button" className="btn primary sm" onClick={() => setOpen(false)}>{t('Готово')}</button></div>
          </div>
        </>
      ) : null}
    </div>
  );
}
