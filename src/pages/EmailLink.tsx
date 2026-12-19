// Страницы для ссылок из писем: подтверждение почты и новый пароль.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { User } from '../../shared/types';
import { Ambient, I } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { t } from '../lib/i18n';

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="page">
      <Ambient />
      <main className="wrap" style={{ display: 'flex', justifyContent: 'center', paddingTop: 72 }}>
        <div className="card col login-card" style={{ alignItems: 'stretch' }}>{children}</div>
      </main>
    </div>
  );
}

export function VerifyEmail() {
  const [sp] = useSearchParams();
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [state, setState] = useState<'busy' | 'change' | 'error'>('busy');
  const [err, setErr] = useState('');
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    // Ссылка одноразовая: убираем её из адресной строки и истории
    const token = sp.get('token') || '';
    history.replaceState(null, '', '/verify-email');
    api.post<{ kind: 'verify' | 'change'; user?: User }>('/api/auth/email/verify', { token })
      .then((r) => { if (r.kind === 'verify' && r.user) { setUser(r.user); nav('/?welcome=1', { replace: true }); } else setState('change'); })
      .catch((e) => { setErr(e.message); setState('error'); });
  }, [sp, setUser, nav]);
  return (
    <Shell>
      {state === 'busy' ? <><span className="mail-ico" aria-hidden="true"><I.send size={26} /></span><h1 className="h2" style={{ fontSize: 22, textAlign: 'center' }}>{t('Проверяем ссылку…')}</h1></> : null}
      {state === 'change' ? <><span className="mail-ico ok" aria-hidden="true"><I.check size={26} /></span><h1 className="h2" style={{ fontSize: 22, textAlign: 'center' }}>{t('Почта подтверждена')}</h1><p className="muted" style={{ margin: 0, textAlign: 'center' }}>{t('Новый адрес сохранён в аккаунте.')}</p><Link className="btn primary" to="/settings#s-account">{t('К настройкам')}</Link></> : null}
      {state === 'error' ? <><h1 className="h2" style={{ fontSize: 22 }}>{t('Ссылка не сработала')}</h1><div className="err" role="alert">{err}</div><p className="muted" style={{ margin: 0, fontSize: 14 }}>{t('Новое письмо можно запросить на странице входа: введи логин и пароль — появится кнопка «Прислать письмо ещё раз».')}</p><Link className="btn primary" to="/login">{t('Ко входу')}</Link></> : null}
    </Shell>
  );
}

export function ResetPassword() {
  const [sp] = useSearchParams();
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [token] = useState(() => sp.get('token') || '');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { history.replaceState(null, '', '/reset-password'); }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== again) { setErr(t('Пароли не совпадают')); return; }
    setErr(''); setBusy(true);
    try { setUser((await api.post<{ user: User }>('/api/auth/reset/email', { token, password })).user); nav('/', { replace: true }); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Shell>
      <form onSubmit={submit} className="col" style={{ gap: 14 }}>
        <h1 className="h2" style={{ fontSize: 24 }}>{t('Новый пароль')}</h1>
        {!token ? <div className="err" role="alert">{t('В ссылке нет кода. Открой ссылку из письма целиком.')}</div> : null}
        <label className="lbl">{t('Новый пароль')}<input className="field" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={1024} autoFocus /></label>
        <label className="lbl">{t('Ещё раз')}<input className="field" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required minLength={8} maxLength={1024} />
          <span className="faint" style={{ fontSize: 13, fontWeight: 400 }}>{t('Не короче 8 символов. Все остальные сеансы завершатся.')}</span></label>
        {err ? <div className="err" role="alert">{err}</div> : null}
        <button className="btn primary" disabled={busy || !token} type="submit">{busy ? t('Секунду…') : t('Сохранить и войти')}</button>
        <Link className="link" style={{ textAlign: 'center' }} to="/login">{t('← Ко входу')}</Link>
      </form>
    </Shell>
  );
}
