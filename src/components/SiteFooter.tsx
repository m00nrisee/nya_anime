import { Link } from 'react-router-dom';
import { LEGAL_TABS } from '../lib/legal';

/** Подвал со ссылками на документы — на всех страницах. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap site-footer-in">
        <span>© {new Date().getFullYear()} Nya Anime</span>
        <nav aria-label="Документы">
          {LEGAL_TABS.map(([k, l]) => <Link key={k} to={'/' + k}>{l}</Link>)}
          <Link to="/status">Состояние сайта</Link>
          <button type="button" className="site-footer-btn" onClick={() => window.dispatchEvent(new Event('nya:hotkeys'))}>Горячие клавиши <kbd>?</kbd></button>
        </nav>
      </div>
    </footer>
  );
}
