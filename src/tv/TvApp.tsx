// ТВ-версия Nya Anime (/tv): крупный интерфейс для пульта — стрелки, ОК, «Назад».
import { useCallback, useEffect, useLayoutEffect } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { I } from '../components/ui';
import { useAuth } from '../lib/auth';
import { focusFirst, focusables, leaveRail, useRemote } from './nav';
import { TvLogin } from './Login';
import { TvCatalog, TvHome, TvLists, TvProfile, TvSchedule, TvSearch, TvTitle } from './screens';
import { Backdrop, Problem } from './ui';
import './tv.css';

const NAV = [
  { to: '/tv', label: 'Главная', icon: I.home, end: true },
  { to: '/tv/search', label: 'Поиск', icon: I.search },
  { to: '/tv/catalog', label: 'Каталог', icon: I.compass },
  { to: '/tv/lists', label: 'Мои списки', icon: I.bookmark, auth: true },
  { to: '/tv/schedule', label: 'Расписание', icon: I.calendar },
];

export default function TvApp() {
  const { user } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();

  // Вся вёрстка в rem: 1rem = 1/120 ширины экрана (16px на 1920). Одинаково на 1080p, 4K и «960×540» в WebView.
  useLayoutEffect(() => {
    const html = document.documentElement;
    const prev = html.style.fontSize;
    const fit = () => { html.style.fontSize = window.innerWidth / 120 + 'px'; };
    fit();
    html.classList.add('tv-mode');
    window.addEventListener('resize', fit);
    return () => { window.removeEventListener('resize', fit); html.style.fontSize = prev; html.classList.remove('tv-mode'); };
  }, []);

  // Новый экран — фокус на главное действие (когда содержимое появится)
  useEffect(() => {
    window.scrollTo(0, 0);
    let n = 0;
    const t = window.setInterval(() => {
      const active = document.activeElement as HTMLElement | null;
      const inMain = active?.hasAttribute('data-tv') && !active.closest('.tv-rail');
      if (inMain || ++n > 40) return window.clearInterval(t);
      const main = document.querySelector('.tv-main');
      if (main && focusables(main).length) { focusFirst(main); window.clearInterval(t); }
    }, 100);
    return () => window.clearInterval(t);
  }, [loc.pathname]);

  const onBack = useCallback(() => {
    const a = document.activeElement as HTMLElement | null;
    // Из меню «Назад» возвращает в содержимое
    const home = loc.pathname === '/tv' || loc.pathname === '/tv/';
    if (a?.closest('.tv-rail')) {
      // Меню на главной — последний шаг: «Назад» уходит наружу (в приложении — выход)
      if (home) return false;
      leaveRail(); return true;
    }
    if (!home) { if (window.history.length > 1) nav(-1); else nav('/tv'); return true; }
    // На главной «Назад» сперва открывает меню
    document.querySelector<HTMLElement>('.tv-rail .tv-rail-item.on')?.focus();
    return true;
  }, [loc.pathname, nav]);
  useRemote(onBack);

  const items = NAV.filter((x) => !x.auth || user);
  return (
    <div className="tv">
      <Backdrop />
      <nav className="tv-rail" aria-label="Меню">
        <span className="tv-logo" aria-label="Nya Anime">Nya<b>.</b></span>
        <div className="tv-rail-items">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => 'tv-rail-item' + (isActive ? ' on' : '')} data-tv="">
              <Icon size={34} /><span>{label}</span>
            </NavLink>
          ))}
        </div>
        <NavLink to={user ? '/tv/me' : '/tv/login'} className={({ isActive }) => 'tv-rail-item tv-rail-me' + (isActive ? ' on' : '')} data-tv="">
          <I.user size={34} /><span>{user ? user.name : 'Войти'}</span>
        </NavLink>
      </nav>
      <main className="tv-main">
        <Routes>
          <Route index element={<TvHome />} />
          <Route path="anime/:id" element={<TvTitle />} />
          <Route path="catalog" element={<TvCatalog />} />
          <Route path="search" element={<TvSearch />} />
          <Route path="lists" element={<TvLists />} />
          <Route path="schedule" element={<TvSchedule />} />
          <Route path="login" element={<TvLogin />} />
          <Route path="me" element={<TvProfile />} />
          <Route path="*" element={<Problem text="Такого экрана нет." />} />
        </Routes>
      </main>
    </div>
  );
}
