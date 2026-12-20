// Кладбище дропов: брошенные тайтлы как надгробия, с эпитафией и кнопкой «Воскресить».
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Grave } from '../../shared/fun';
import { EPITAPH_MAX } from '../../shared/fun';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { fmtDate, plural } from '../lib/format';
import '../components/fun.css';
import { FI } from '../components/funIcons';

export default function Cemetery() {
  const r = useLoad(() => api.get<{ items: Grave[] }>('/api/cemetery'), []);
  const n = r.data?.items.length ?? 0;
  return (
    <main className="wrap col" style={{ gap: 18, paddingBottom: 64 }}>
      <PageHead title="Кладбище дропов" count={r.data ? `${n} ${plural(n, 'могилка', 'могилки', 'могилок')}` : undefined} />
      <p className="muted" style={{ margin: 0, maxWidth: 640 }}>Здесь покоятся брошенные тайтлы. Напиши каждому эпитафию — или воскреси, если захочется дать второй шанс.</p>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Skeleton h={280} r={16} /> : null}
      {r.data && !n ? <div className="card fun-panel" style={{ alignItems: 'center', textAlign: 'center' }}><span className="fun-empty-ico" aria-hidden="true"><FI.sprout size={30} /></span><b>Кладбище пустует</b><span className="muted">Ты не бросил ни одного тайтла. Уважение.</span></div> : null}
      {r.data && n ? <div className="graves">{r.data.items.map((g) => <GraveCard key={g.id} g={g} onChange={r.reload} />)}</div> : null}
    </main>
  );
}

function GraveCard({ g, onChange }: { g: Grave; onChange: () => void }) {
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(g.epitaph ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api.put('/api/cemetery/' + g.id, { epitaph: text }); setEdit(false); onChange(); } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const revive = async () => {
    setBusy(true);
    try { await api.put('/api/entries/' + g.id, { status: 'watching' }); toast(`«${g.title}» воскрешён и снова в «Смотрю»`); onChange(); } catch (e: any) { toast(e.message); setBusy(false); }
  };
  return (
    <article className="grave">
      <Link to={'/anime/' + g.url} className="grave-pic"><Poster src={g.poster} alt="" /></Link>
      <div className="grave-stone">
        <span className="grave-rip" aria-hidden="true">R.I.P.</span>
        <Link to={'/anime/' + g.url} className="grave-title">{g.title}</Link>
        <span className="faint grave-dates">{g.episode ? `дожил до ${g.episode}-й серии` : 'не пережил первую серию'}{g.total ? ` из ${g.total}` : ''} · {fmtDate(g.at)}</span>
        {edit ? (
          <div className="col" style={{ gap: 6, width: '100%' }}>
            <input className="field" autoFocus maxLength={EPITAPH_MAX} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEdit(false); }} placeholder="Здесь лежит…" />
            <div className="row" style={{ gap: 6, justifyContent: 'center' }}><button className="btn sm" disabled={busy} onClick={save}>Сохранить</button><button className="btn sm ghost" onClick={() => setEdit(false)}>Отмена</button></div>
          </div>
        ) : (
          <button className="grave-epitaph" onClick={() => setEdit(true)} title="Изменить эпитафию">
            {g.epitaph ? <q>{g.epitaph}</q> : <span className="faint">Написать эпитафию <I.pen size={12} /></span>}
          </button>
        )}
        {g.reason && !edit ? <span className="faint grave-reason">Причина: {g.reason}</span> : null}
        <button className="btn sm ghost grave-revive" disabled={busy} onClick={revive}><I.sparkle size={14} />Воскресить</button>
      </div>
    </article>
  );
}
