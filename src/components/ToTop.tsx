import { useEffect, useState } from 'react';
import { I } from './ui';
import { t } from '../lib/i18n';

/** Кнопка «Наверх» на длинных страницах. */
export function ToTop() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = () => setOn(window.scrollY > 1400);
    f();
    window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, []);
  if (!on) return null;
  return (
    <button className="to-top" aria-label={t('Наверх')} data-tip={t('Наверх')} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
      <I.chevron size={18} style={{ transform: 'rotate(180deg)' }} />
    </button>
  );
}
