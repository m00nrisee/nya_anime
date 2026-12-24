import { ToTop } from './components/ToTop';
import { HolidayDecor } from './components/Holiday';
import type React from 'react';
import { Fragment, lazy, Suspense, useEffect } from 'react';
import { usePrefs } from './lib/prefs';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Header } from './components/Header';
import { Hotkeys } from './components/Hotkeys';
import { SiteFooter } from './components/SiteFooter';
import { SectionLayout } from './components/SectionRail';
import { useAuth } from './lib/auth';
import { TV_ENABLED } from '../shared/features';
import { setWelcome, useWelcomePending } from './lib/welcome';
import Home from './pages/Home';

const WatchPreview = import.meta.env.DEV ? lazy(() => import('./pages/WatchPreview')) : null;
const Title = lazy(() => import('./pages/Title'));
const Catalog = lazy(() => import('./pages/Catalog'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Tops = lazy(() => import('./pages/Tops'));
const Tracker = lazy(() => import('./pages/Tracker'));
const Top = lazy(() => import('./pages/Top'));
const Community = lazy(() => import('./pages/Community'));
const PublicProfile = lazy(() => import('./pages/PublicProfile'));
const People = lazy(() => import('./pages/People'));
const News = lazy(() => import('./pages/News'));
const NewsPostPage = lazy(() => import('./pages/News').then((m) => ({ default: m.NewsPostPage })));
const PublicCollection = lazy(() => import('./pages/Collections').then((m) => ({ default: m.PublicCollection })));
const ProfileSettings = lazy(() => import('./pages/ProfileSettings'));
const Messages = lazy(() => import('./pages/Messages'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Genres = lazy(() => import('./pages/Genres'));
const Franchises = lazy(() => import('./pages/Franchises'));
const FranchisePage = lazy(() => import('./pages/Franchises').then((m) => ({ default: m.FranchisePage })));
const ImportList = lazy(() => import('./pages/ImportList'));
const Wrapped = lazy(() => import('./pages/Wrapped'));
const Reports = lazy(() => import('./pages/Reports'));
const Login = lazy(() => import('./pages/Login'));
const Legal = lazy(() => import('./pages/Legal'));
const Random = lazy(() => import('./pages/Random'));
const Plan = lazy(() => import('./pages/Plan'));
const Season = lazy(() => import('./pages/Season'));
const Quiz = lazy(() => import('./pages/Quiz'));
const Swipe = lazy(() => import('./pages/Swipe'));
const Clubs = lazy(() => import('./pages/Clubs'));
const ClubPage = lazy(() => import('./pages/Clubs').then((m) => ({ default: m.ClubPage })));
const Rooms = lazy(() => import('./pages/Rooms'));
const RoomPage = lazy(() => import('./pages/Room'));
const Challenges = lazy(() => import('./pages/Challenges'));
const TierLists = lazy(() => import('./pages/TierLists'));
const TierListView = lazy(() => import('./pages/TierLists').then((m) => ({ default: m.TierListView })));
const TierListEditor = lazy(() => import('./pages/TierLists').then((m) => ({ default: m.TierListEditor })));
const VerifyEmail = lazy(() => import('./pages/EmailLink').then((m) => ({ default: m.VerifyEmail })));
const ResetPassword = lazy(() => import('./pages/EmailLink').then((m) => ({ default: m.ResetPassword })));
const Settings = lazy(() => import('./pages/Settings'));
const History = lazy(() => import('./pages/History'));
const Journal = lazy(() => import('./pages/Journal'));
const Status = lazy(() => import('./pages/Status'));
const Onboarding = lazy(() => import('./components/Onboarding'));
const HoverCards = lazy(() => import('./components/MiniProfile'));
const Celebration = lazy(() => import('./components/Celebration'));
const Cemetery = lazy(() => import('./pages/Cemetery'));
const CharWeek = lazy(() => import('./pages/CharWeek'));
const Collections = lazy(() => import('./pages/Collections'));
const TvApp = TV_ENABLED ? lazy(() => import('./tv/TvApp')) : null;
const TvCode = TV_ENABLED ? lazy(() => import('./pages/TvCode')) : null;
const CollectionPage = lazy(() => import('./pages/Collections').then((m) => ({ default: m.CollectionPage })));

/** Страница только для вошедших: гостя отправляем на вход и возвращаем обратно. */
function Private({ children }: { children: React.ReactElement }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return null;
  if (!user) return <Navigate to={'/login?next=' + encodeURIComponent(loc.pathname + loc.search)} replace />;
  return children;
}

/** Старая ссылка /welcome: снова открыть окно знакомства. */
function StartWelcome() {
  useEffect(() => { setWelcome('pending'); }, []);
  return <Navigate to="/" replace />;
}

/** Окно знакомства после регистрации — поверх любой страницы, пока не пройдено или не пропущено. */
function WelcomeGate() {
  const { user } = useAuth();
  const pending = useWelcomePending();
  if (!user || !pending) return null;
  return <Suspense fallback={null}><Onboarding /></Suspense>;
}

export default function App() {
  const loc = useLocation();
  // Смена языка перерисовывает весь интерфейс
  const { lang } = usePrefs();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  // Ссылка с якорем (например /settings#s-notify): ждём, пока раздел появится, и прокручиваем к нему
  useEffect(() => {
    if (!loc.hash || loc.pathname.startsWith('/anime/')) return;
    let n = 0;
    const id = loc.hash.slice(1);
    const tick = window.setInterval(() => {
      const el = document.getElementById(decodeURIComponent(id));
      if (el || ++n > 30) { window.clearInterval(tick); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }, 100);
    return () => window.clearInterval(tick);
  }, [loc.pathname, loc.hash]);
  // ТВ-версия — свой интерфейс для пульта, без шапки и подвала сайта
  if (!TV_ENABLED) {
    // Закрыта: старые ссылки ведут на обычный сайт
    if (/^\/tv(-code)?(\/|$)/.test(loc.pathname)) return <Navigate to="/" replace />;
    const q = new URLSearchParams(loc.search);
    if (q.has('tv')) { q.delete('tv'); return <Navigate to={{ pathname: loc.pathname, search: q.toString(), hash: loc.hash }} replace />; }
  }
  if (TvApp && /^\/tv(\/|$)/.test(loc.pathname)) return <Suspense fallback={null}><Routes><Route path="/tv/*" element={<TvApp key={lang} />} /></Routes></Suspense>;
  return (
    <Fragment key={lang}>
      <Header />
      <HolidayDecor />
      <ToTop />
      <Hotkeys />
      <WelcomeGate />
      <Suspense fallback={null}><HoverCards /></Suspense>
      <Suspense fallback={null}><Celebration /></Suspense>
      <SectionLayout>
      <Suspense fallback={<div className="wrap" style={{ minHeight: '60vh' }} />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/anime/:id" element={<Title />} />
          {WatchPreview ? <Route path="/watch-preview/:id" element={<Private><WatchPreview /></Private>} /> : null}
          <Route path="/random" element={<Random />} />
          <Route path="/status" element={<Status />} />
          <Route path="/welcome" element={<Private><StartWelcome /></Private>} />
          <Route path="/season" element={<Season />} />
          <Route path="/quiz" element={<Quiz />} />
          <Route path="/swipe" element={<Swipe />} />
          <Route path="/clubs" element={<Clubs />} />
          <Route path="/clubs/:slug" element={<ClubPage />} />
          <Route path="/rooms" element={<Rooms />} />
          <Route path="/rooms/:code" element={<RoomPage />} />
          <Route path="/challenges" element={<Private><Challenges /></Private>} />
          <Route path="/cemetery" element={<Private><Cemetery /></Private>} />
          <Route path="/charweek" element={<CharWeek />} />
          <Route path="/tierlists" element={<TierLists />} />
          <Route path="/tierlists/new" element={<Private><TierListEditor /></Private>} />
          <Route path="/tierlists/:id" element={<TierListView />} />
          <Route path="/tierlists/:id/edit" element={<Private><TierListEditor /></Private>} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="/catalog/ongoing" element={<Catalog key="ongoing" preset="ongoing" />} />
          <Route path="/catalog/announces" element={<Catalog key="announces" preset="announcement" />} />
          <Route path="/genres" element={<Genres />} />
          <Route path="/franchises" element={<Franchises />} />
          <Route path="/franchises/:key" element={<FranchisePage />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/top" element={<Top />} />
          <Route path="/top100" element={<Navigate to="/top" replace />} />
          <Route path="/community" element={<Community />} />
          <Route path="/u/:handle" element={<PublicProfile />} />
          <Route path="/people" element={<People />} />
          <Route path="/news" element={<News />} />
          <Route path="/news/:id" element={<NewsPostPage />} />
          <Route path="/c/:id" element={<PublicCollection />} />
          <Route path="/profile" element={<Private><ProfileSettings /></Private>} />
          <Route path="/messages" element={<Private><Messages /></Private>} />
          <Route path="/messages/:handle" element={<Private><Messages /></Private>} />
          <Route path="/notifications" element={<Private><Notifications /></Private>} />
          <Route path="/guides" element={<Navigate to="/franchises?tab=guides" replace />} />
          <Route path="/tops" element={<Private><Tops /></Private>} />
          <Route path="/tracker" element={<Private><Tracker /></Private>} />
          <Route path="/plan" element={<Private><Plan /></Private>} />
          <Route path="/import" element={<Private><ImportList /></Private>} />
          <Route path="/wrapped" element={<Private><Wrapped /></Private>} />
          <Route path="/history" element={<Private><History /></Private>} />
          <Route path="/journal" element={<Private><Journal /></Private>} />
          <Route path="/collections" element={<Private><Collections /></Private>} />
          <Route path="/collections/:id" element={<Private><CollectionPage /></Private>} />
          <Route path="/reports" element={<Private><Reports /></Private>} />
          <Route path="/settings" element={<Private><Settings /></Private>} />
          {TvCode ? <Route path="/tv-code" element={<Private><TvCode /></Private>} /> : null}
          <Route path="/login" element={<Login mode="login" />} />
          <Route path="/register" element={<Login mode="register" />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          {(['about', 'rules', 'privacy', 'copyright'] as const).map((k) => <Route key={k} path={'/' + k} element={<Legal key={k} kind={k} />} />)}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      </SectionLayout>
      <SiteFooter />
    </Fragment>
  );
}

function NotFound() {
  return (
    <main className="wrap">
      <div className="empty" style={{ marginTop: 40 }}>
        <div className="h2" style={{ color: 'var(--text)', marginBottom: 8 }}>Такой страницы нет</div>
        <a className="link" href="/">На главную</a>
      </div>
    </main>
  );
}
