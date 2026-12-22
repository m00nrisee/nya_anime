// Подтверждение входа на телевизоре: код с экрана ТВ вводят здесь, на телефоне или компьютере, где уже вошли.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Ambient, I } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { t } from '../lib/i18n';

const fmt = (v: string) => {
  const s = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return s.length > 4 ? s.slice(0, 4) + '-' + s.slice(4) : s;
};

export default function TvCode() {
  const [sp] = useSearchParams();
  const { user } = useAuth();
  const [code, setCode] = useState(() => fmt(sp.get('c') || ''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try { await api.post('/api/tv/approve', { code }); setOk(true); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="page">
      <Ambient />
      <main className="wrap" style={{ display: 'flex', justifyContent: 'center', paddingTop: 72 }}>
        {ok ? (
          <div className="card col login-card" style={{ alignItems: 'center', textAlign: 'center' }}>
            <span className="mail-ico" aria-hidden="true"><I.checkCircle size={26} /></span>
            <h1 className="h2" style={{ fontSize: 24 }}>{t('Готово')}</h1>
            <p className="muted" style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>{t('Через пару секунд телевизор войдёт в аккаунт')} <b style={{ color: 'var(--hi)' }}>{user?.name}</b>. {t('Выйти на нём можно в')} <Link className="link" to="/settings#s-security">{t('настройках → «Безопасность»')}</Link>.</p>
            <Link className="link" to="/">{t('На главную')}</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="card col login-card">
            <h1 className="h2" style={{ fontSize: 24 }}>{t('Вход на телевизоре')}</h1>
            <p className="muted" style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>{t('Введи код с экрана телевизора — он войдёт в твой аккаунт')} <b style={{ color: 'var(--hi)' }}>{user?.name}</b>.</p>
            <label className="lbl">
              {t('Код с телевизора')}
              <input className="field code-field" value={code} onChange={(e) => setCode(fmt(e.target.value))} placeholder="ABCD-EFGH" autoComplete="off" autoCapitalize="characters" spellCheck={false} required minLength={9} maxLength={9} autoFocus={!code} style={{ letterSpacing: '0.12em', fontWeight: 700 }} />
            </label>
            <p className="faint" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}><I.lock size={12} /> {t('Вводи только код со своего телевизора. Если код прислал кто-то другой — не вводи: он получит доступ к твоему аккаунту.')}</p>
            {err ? <div className="err" role="alert" style={{ fontSize: 15 }}>{err}</div> : null}
            <button className="btn primary" disabled={busy || code.length !== 9} type="submit">{busy ? t('Секунду…') : t('Войти на телевизоре')}</button>
          </form>
        )}
      </main>
    </div>
  );
}
