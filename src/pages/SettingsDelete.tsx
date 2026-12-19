import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { I } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { SetCard } from './SettingsCard';

/** Удаление аккаунта: пароль + явное подтверждение. Необратимо. */
export function DeleteAccount() {
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!user) return null;
  const admin = user.role === 'admin';
  const go = async () => {
    setBusy(true); setErr('');
    try {
      await api.post('/api/me/delete', { password: pw });
      setUser(null);
      nav('/', { replace: true });
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <SetCard title="Удалить аккаунт" sub="Список, история, профиль, комментарии и сообщения удалятся навсегда" icon={<I.trash size={18} />} danger>
      {admin ? <p className="faint" style={{ margin: 0 }}>Аккаунт администратора отсюда удалить нельзя.</p> : !open ? (
        <div className="col" style={{ gap: 10 }}>
          <p className="faint" style={{ margin: 0, fontSize: 14 }}>Перед удалением можно выгрузить свои данные в разделе «Данные» выше.</p>
          <button className="btn ghost" style={{ alignSelf: 'flex-start', color: 'var(--danger, #ff6b7a)' }} onClick={() => setOpen(true)}>Удалить аккаунт…</button>
        </div>
      ) : (
        <form className="col" style={{ gap: 10, maxWidth: 420 }} onSubmit={(e) => { e.preventDefault(); if (sure && pw) go(); }}>
          <label className="col" style={{ gap: 6 }}>
            <span style={{ fontSize: 14 }}>Пароль от аккаунта</span>
            <input className="field" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
          <label className="row" style={{ gap: 8, fontSize: 14 }}>
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
            Понимаю, что восстановить аккаунт будет нельзя
          </label>
          {err ? <span role="alert" style={{ color: 'var(--danger, #ff6b7a)', fontSize: 14 }}>{err}</span> : null}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary" type="submit" disabled={!sure || !pw || busy}>{busy ? 'Удаляю…' : 'Удалить навсегда'}</button>
            <button className="btn ghost" type="button" onClick={() => { setOpen(false); setPw(''); setSure(false); setErr(''); }}>Отмена</button>
          </div>
        </form>
      )}
    </SetCard>
  );
}
