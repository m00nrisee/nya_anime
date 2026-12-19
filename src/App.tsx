import { HolidayDecor } from './components/Holiday';
import type React from 'react';
import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Header } from './components/Header';
import { WatchReturn } from './components/WatchReturn';
import { useAuth } from './lib/auth';
import Home from './pages/Home';

const Title = lazy(() => import('./pages/Title'));
const Catalog = lazy(() => import('./pages/Catalog'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Tops = lazy(() => import('./pages/Tops'));
const Tracker = lazy(() => import('./pages/Tracker'));
const Top100 = lazy(() => import('./pages/Top100'));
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
const Settings = lazy(() => import('./pages/Settings'));
const History = lazy(() => import('./pages/History'));
const Journal = lazy(() => import('./pages/Journal'));
const Collections = lazy(() => import('./pages/Collections'));
const CollectionPage = lazy(() => import('./pages/Collections').then((m) => ({ default: m.CollectionPage })));

/** Страница только для вошедших: гостя отправляем на вход и возвращаем обратно. */
function Private({ children }: { children: React.ReactElement }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return null;
  if (!user) return <Navigate to={'/login?next=' + encodeURIComponent(loc.pathname + loc.search)} replace />;
  return children;
}

export default function App() {
  const loc = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  return (
    <>
      <Header />
      <WatchReturn />
      <HolidayDecor />
      <Suspense fallback={<div className="wrap" style={{ minHeight: '60vh' }} />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/anime/:id" element={<Title />} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="/catalog/ongoing" element={<Catalog key="ongoing" preset="ongoing" />} />
          <Route path="/catalog/announces" element={<Catalog key="announces" preset="announcement" />} />
          <Route path="/genres" element={<Genres />} />
          <Route path="/franchises" element={<Franchises />} />
          <Route path="/franchises/:key" element={<FranchisePage />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/top100" element={<Top100 />} />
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
          <Route path="/import" element={<Private><ImportList /></Private>} />
          <Route path="/wrapped" element={<Private><Wrapped /></Private>} />
          <Route path="/history" element={<Private><History /></Private>} />
          <Route path="/journal" element={<Private><Journal /></Private>} />
          <Route path="/collections" element={<Private><Collections /></Private>} />
          <Route path="/collections/:id" element={<Private><CollectionPage /></Private>} />
          <Route path="/reports" element={<Private><Reports /></Private>} />
          <Route path="/settings" element={<Private><Settings /></Private>} />
          <Route path="/login" element={<Login mode="login" />} />
          <Route path="/register" element={<Login mode="register" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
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
