import { createContext, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { t as tr } from '../lib/i18n';
import { inSection, SECTIONS, tabActive } from './Header';
import { useMedia } from '../lib/useMedia';

const Slot = createContext<HTMLElement | null>(null);
const WIDE = '(min-width: 1100px)';
/** Страницы на всю ширину, без боковой колонки (профиль с баннером). */
const FULL = ['/u/'];

/**
 * Раздел с вкладками (Каталог, Мой список, Сообщество…): на широком экране вкладки стоят
 * в левой липкой колонке, под ними страница может показать свою панель (фильтры каталога).
 * На узком экране остаётся горизонтальная строка вкладок под шапкой.
 */
export function SectionLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const wide = useMedia(WIDE);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const section = SECTIONS.map((s) => ({ ...s, tabs: s.tabs.filter((t) => !t.priv || user) })).find((s) => s.tabs.length > 1 && inSection(s, pathname));
  if (!section || !wide || FULL.some((p) => pathname.startsWith(p))) return <Slot.Provider value={null}>{children}</Slot.Provider>;
  return (
    <div className="sect-shell">
      <aside className="sect-rail">
        <div className="sect-rail-in">
          <nav className="sect-tabs" aria-label={tr(section.label)}>
            <div className="sect-rail-h">{tr(section.label)}</div>
            {section.tabs.map((t) => {
              const on = tabActive(t, pathname);
              return <Link key={t.to} to={t.to} className={on ? 'active' : undefined} aria-current={on ? 'page' : undefined}>{tr(t.label)}</Link>;
            })}
          </nav>
          <div className="sect-slot" ref={setSlot} />
        </div>
      </aside>
      <div className="sect-main"><Slot.Provider value={slot}>{children}</Slot.Provider></div>
    </div>
  );
}

/** Показать содержимое в боковой колонке раздела. Возвращает false, если колонки нет (узкий экран). */
export function useRailSlot() { return useContext(Slot); }
export function RailPortal({ children }: { children: ReactNode }) {
  const slot = useRailSlot();
  return slot ? createPortal(children, slot) : null;
}
