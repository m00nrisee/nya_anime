import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Entry, Status, Top, TopItem } from '../../shared/types';
import { STATUS_LABEL } from '../../shared/types';
import { PublishTop } from '../components/PublishTop';
import { ErrorBox, I, Modal, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { PageHead, PICKS_TABS, TabLinks } from '../components/layout';
import { plural } from '../lib/format';
import { COUNT_CHOICES, shortfallText, topBuildBody, type CountChoice } from '../lib/topCount';
import { useConfirm } from '../components/ds';

type Taste = { liked: { id: number; title: string; score: number | null }[]; dropped: number; dismissed: number; genres: string[] };
const NEW = -1;

export default function Tops() {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const tops = useLoad(() => api.get<{ items: Top[] }>('/api/tops'), []);
  const taste = useLoad(() => api.get<Taste>('/api/taste'), []);
  const ents = useLoad(() => api.get<{ items: Entry[] }>('/api/entries'), []);
  const [mine, setMine] = useState<Record<number, Status>>({});
  useEffect(() => setMine(Object.fromEntries((ents.data?.items || []).map((e) => [e.animeId, e.status]))), [ents.data]);

  const list = tops.data?.items || [];
  const selId = sp.get('top') ? Number(sp.get('top')) : list[0]?.id ?? NEW;
  const sel = list.find((t) => t.id === selId) || null;
  const pick = (id: number) => setSp(id === NEW ? { top: 'new' } : { top: String(id) }, { replace: true });
  const isNew = sp.get('top') === 'new' || (!list.length && !!tops.data);

  const replace = (t: Top) => tops.setData((d) => d && { items: d.items.some((x) => x.id === t.id) ? d.items.map((x) => (x.id === t.id ? t : x)) : [...d.items, t] });

  return (
    <main className="wrap" style={{ paddingBottom: 64 }}>
      <PageHead title="Подборки" count={tops.data ? list.length : null} side={<><TabLinks label="Подборки" tabs={PICKS_TABS} /><button className="btn primary sm" onClick={() => pick(NEW)}><I.plus size={14} />Новый топ</button></>} />
      {tops.error ? <ErrorBox text={tops.error} retry={tops.reload} /> : null}
      <div role="tablist" aria-label="Сохранённые топы" className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 18 }}>
        {tops.loading && !tops.data ? [0, 1, 2].map((i) => <Skeleton key={i} w={160} h={44} r={999} />) : null}
        {list.map((t) => {
          const on = !isNew && t.id === sel?.id;
          return (
            <button key={t.id} role="tab" aria-selected={on} onClick={() => pick(t.id)} className="row" style={{ gap: 8, height: 44, padding: '0 14px 0 6px', borderRadius: 999, border: 0, cursor: 'pointer', background: on ? 'var(--sel)' : 'var(--card)', color: on ? 'var(--hi)' : 'var(--text)' }}>
              <span className="row" style={{ gap: 0 }}>
                {t.items.slice(0, 3).map((c, i) => (
                  <Poster key={c.id} src={c.poster} alt="" style={{ width: 22, height: 32, borderRadius: 999, marginLeft: i ? -8 : 0, border: '2px solid var(--surf-2)' }} />
                ))}
              </span>
              <span style={{ fontWeight: 600, fontSize: 13 }}>{t.name}</span>
              <span style={{ fontSize: 12, color: 'var(--muted-2)' }}>{t.items.length}</span>
            </button>
          );
        })}
        {taste.data?.liked.length ? <span className="muted" style={{ fontSize: 12, marginLeft: 'auto' }}>Учитываю {taste.data.liked.length} {plural(taste.data.liked.length, 'понравившийся тайтл', 'понравившихся тайтла', 'понравившихся тайтлов')}</span> : null}
      </div>
      <section className="col" style={{ gap: 16, minWidth: 0 }}>
        {!isNew && sel ? <PublishTop key={sel.id} topId={sel.id} /> : null}
        {isNew ? (
          <Editor key="new" top={null} onSaved={(t) => { replace(t); pick(t.id); }} />
        ) : sel ? (
          <Editor key={sel.id} top={sel} mine={mine} setMine={setMine} onSaved={replace} onDeleted={() => { tops.setData((d) => d && { items: d.items.filter((x) => x.id !== sel.id) }); setSp({}, { replace: true }); toast('Топ удалён'); }} />
        ) : tops.loading ? <Skeleton h={400} r={22} /> : null}
      </section>
    </main>
  );
}

function Editor({ top, mine = {}, setMine, onSaved, onDeleted }: { top: Top | null; mine?: Record<number, Status>; setMine?: (f: (m: Record<number, Status>) => Record<number, Status>) => void; onSaved: (t: Top) => void; onDeleted?: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [prompt, setPrompt] = useState(top?.prompt || '');
  const [name, setName] = useState(top?.name || '');
  const [busy, setBusy] = useState<'' | 'build' | 'copy' | 'drop'>('');
  const [all, setAll] = useState(false);
  const [paste, setPaste] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [droppedN, setDroppedN] = useState(0);
  const [count, setCount] = useState<CountChoice>('auto');
  const items = top?.items || [];
  const changed = top ? prompt.trim() !== top.prompt.trim() : !!prompt.trim();

  const build = async () => {
    setBusy('build');
    try {
      const r = top
        ? await api.put<{ top: Top }>('/api/tops/' + top.id, topBuildBody({ prompt, rebuild: true }, count))
        : await api.post<{ top: Top }>('/api/tops', topBuildBody({ prompt, name }, count));
      onSaved(r.top);
      setDroppedN(0);
      toast(top ? 'Топ обновлён' : 'Топ собран и сохранён');
    } catch (e: any) { toast(e.message); } finally { setBusy(''); }
  };
  const copy = async () => {
    setBusy('copy');
    try {
      const r = await api.post<{ text: string }>('/api/tops/claude-prompt', { prompt });
      await navigator.clipboard.writeText(r.text);
      toast({ text: 'Запрос скопирован. Вставь его в Claude, а ответ — сюда.', action: { label: 'Вставить ответ', run: () => setPaste(true) } });
    } catch (e: any) { toast(e.message || 'Не получилось скопировать'); } finally { setBusy(''); }
  };
  const drop = async (it: TopItem) => {
    if (!top) return;
    try {
      const r = await api.post<{ top: Top }>(`/api/tops/${top.id}/drop`, { animeId: it.id });
      onSaved(r.top);
      setDroppedN((n) => n + 1);
    } catch (e: any) { toast(e.message); }
  };
  const plan = async (it: TopItem) => {
    const cur = mine[it.id];
    try {
      if (cur === 'planned') {
        await api.del('/api/entries/' + it.id);
        setMine?.((m) => { const n = { ...m }; delete n[it.id]; return n; });
      } else if (!cur) {
        await api.put('/api/entries/' + it.id, { status: 'planned' });
        setMine?.((m) => ({ ...m, [it.id]: 'planned' }));
        toast(`«${it.title}» в планах`);
      }
    } catch (e: any) { toast(e.message); }
  };
  const rename = async () => {
    setRenaming(false);
    if (!top || !name.trim() || name === top.name) return setName(top?.name || '');
    const r = await api.put<{ top: Top }>('/api/tops/' + top.id, { name }).catch(() => null);
    if (r) onSaved(r.top);
  };
  const del = async () => {
    if (!top || !(await confirm({ title: `Удалить топ «${top.name}»?`, ok: 'Удалить', danger: true }))) return;
    await api.del('/api/tops/' + top.id).catch(() => {});
    onDeleted?.();
  };

  const shown = all ? items : items.slice(0, 10);
  const requested = top?.requestedCount;
  const shortfall = top ? shortfallText(items.length, requested) : null;
  const meta = top ? `${items.length} ${plural(items.length, 'тайтл', 'тайтла', 'тайтлов')} · обновлён ${new Date(top.updatedAt * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}` : 'Новый';

  return (
    <>
      <div className="card col" style={{ padding: 20, gap: 14 }}>
        <div className="row" style={{ alignItems: 'baseline', gap: 12 }}>
          {renaming ? (
            <input className="field" autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && rename()} maxLength={80} aria-label="Название топа" style={{ fontSize: 18, fontWeight: 700, maxWidth: 520 }} />
          ) : (
            <h2 style={{ fontSize: 20, fontWeight: 700 }}>{top ? top.name : 'Новый топ'}</h2>
          )}
          <span className="muted" style={{ fontSize: 13 }}>{meta}</span>
          {top ? (
            <span className="row" style={{ marginLeft: 'auto', gap: 6 }}>
              <button className="icon-btn" aria-label="Переименовать" title="Переименовать" onClick={() => setRenaming(true)}><I.edit size={16} /></button>
              <button className="icon-btn" aria-label="Удалить топ" title="Удалить топ" onClick={del}><I.trash size={16} /></button>
            </span>
          ) : null}
        </div>
        <label className="lbl">
          Запрос
          <textarea className="field" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={1000}
            placeholder="Например: спокойное и уютное, как Фрирен, до 26 серий, без исекаев"
            onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && build()} style={{ resize: 'vertical', minHeight: 84, lineHeight: 1.5 }} />
        </label>
        <div className="row" role="radiogroup" aria-label="Сколько тайтлов" style={{ gap: 6, flexWrap: 'wrap' }}>
          <span className="muted" style={{ fontSize: 13, marginRight: 4 }}>Тайтлов</span>
          {(['auto', ...COUNT_CHOICES] as CountChoice[]).map((c) => (
            <button key={c} type="button" role="radio" aria-checked={count === c} className="chip" disabled={!!busy} onClick={() => setCount(c)}
              title={c === 'auto' ? (top ? 'Как раньше или как написано в запросе' : 'Как написано в запросе, иначе 20') : undefined} style={{ cursor: 'pointer', border: 0, ...(count === c ? { background: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--on-accent)' } : null) }}>
              {c === 'auto' ? (top && requested ? `Как было (${requested})` : 'Авто') : c}
            </button>
          ))}
        </div>
        {top?.rules.length ? (
          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
            {top.rules.map((r) => <span key={r} className="chip accent">{r}</span>)}
          </div>
        ) : null}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn primary sm" disabled={!!busy} onClick={build}>
            <I.refresh size={16} />{busy === 'build' ? 'Собираю…' : top ? (changed ? 'Пересобрать по запросу' : 'Обновить топ') : 'Собрать топ'}
          </button>
          <button className="btn ghost sm" disabled={!!busy} onClick={copy}><I.copy size={14} />{busy === 'copy' ? 'Готовлю…' : 'Запрос для Claude'}</button>
          <button className="btn ghost sm" disabled={!!busy} onClick={() => setPaste(true)}><I.paste size={14} />Вставить ответ</button>
          {droppedN ? <span className="muted" style={{ fontSize: 13, marginLeft: 6 }}>Убрано {droppedN}</span> : null}
        </div>
      </div>

      {shortfall && busy !== 'build' ? <div className="muted" role="status" style={{ fontSize: 14 }}>{shortfall}</div> : null}
      {busy === 'build' && !items.length ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} h={160} r={14} />) : null}
      {items.length ? (
        <ol className="grid2" style={{ listStyle: 'none', margin: 0, padding: 0, opacity: busy === 'build' ? 0.5 : 1, transition: 'opacity .2s' }}>
          {shown.map((it, i) => {
            const st = mine[it.id];
            return (
              <li key={it.id} className="hcard" style={{ gridTemplateColumns: '90px minmax(0, 1fr)', height: '100%' }}>
                <Link to={'/anime/' + it.url} className="pz" style={{ position: 'relative', borderRadius: 10 }} tabIndex={-1} aria-hidden="true">
                  <Poster src={it.poster} alt="" />
                  <span className="chip badge-l" style={{ background: i < 3 ? 'var(--accent)' : 'var(--scrim)', color: i < 3 ? 'var(--on-accent)' : '#fff' }}>{i + 1}</span>
                </Link>
                <span className="col" style={{ gap: 6, minWidth: 0 }}>
                  <Link to={'/anime/' + it.url} className="ht">{it.title}</Link>
                  <span className="row" style={{ gap: 10, fontSize: 13, color: 'var(--muted-2)', flexWrap: 'wrap' }}>
                    {it.mal || it.rating ? <span className="row x-rating" style={{ gap: 4, fontWeight: 700, color: 'var(--text)' }}><I.star size={12} style={{ color: 'var(--yellow)' }} />{(it.mal || it.rating)!.toFixed(it.mal ? 2 : 1)}</span> : null}
                    {it.episodes ? <span>{it.episodes}</span> : null}
                    {it.hooks ? <span style={{ color: it.hooks === 'Да' ? 'var(--green)' : 'var(--muted-2)' }}>{it.hooks === 'Да' ? 'Цепляет сразу' : it.hooks === 'Средне' ? 'Раскачивается' : 'Раскачивается долго'}</span> : null}
                  </span>
                  <span style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.45 }}>{it.why}</span>
                  <span className="row" style={{ gap: 6, marginTop: 'auto', paddingTop: 4 }}>
                    {st && st !== 'planned' ? (
                      <span className="chip outline">{STATUS_LABEL[st]}</span>
                    ) : (
                      <button aria-pressed={st === 'planned'} onClick={() => plan(it)} className={'btn xs' + (st ? '' : ' ghost')} style={st ? { background: 'var(--green)', color: 'var(--green-bg)' } : undefined}>
                        {st ? <I.check size={11} /> : <I.plus size={11} />}{st ? 'В планах' : 'В планы'}
                      </button>
                    )}
                    <button className="btn ghost xs" aria-label={'Не то, убрать «' + it.title + '» из топа'} title="Не то, убрать из топа" onClick={() => drop(it)}><I.x size={11} />Не то</button>
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      ) : top && busy !== 'build' ? (
        <div className="empty dashed">Топ пустой</div>
      ) : !top && busy !== 'build' ? (
        <div className="empty dashed">Напиши запрос и нажми «Собрать топ»</div>
      ) : null}
      {items.length > 10 && !all ? <button className="btn ghost" style={{ alignSelf: 'center' }} onClick={() => setAll(true)}>Показать все {items.length}</button> : null}
      {paste ? <PasteModal top={top} prompt={prompt} onClose={() => setPaste(false)} onSaved={(t, missed) => { setPaste(false); onSaved(t); toast(missed.length ? `Сохранено. Не нашёл в каталоге: ${missed.slice(0, 3).join(', ')}${missed.length > 3 ? '…' : ''}` : 'Ответ Claude сохранён как топ'); }} /> : null}
    </>
  );
}

function PasteModal({ top, prompt, onClose, onSaved }: { top: Top | null; prompt: string; onClose: () => void; onSaved: (t: Top, missed: string[]) => void }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'new' | 'replace'>(top ? 'replace' : 'new');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const n = useMemo(() => text.split('\n').filter((l) => /^\s*(\d+[.)]|[-•*])\s+/.test(l)).length, [text]);
  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      const r = await api.post<{ top: Top; missed: string[] }>('/api/tops/import-text', { text, prompt, topId: mode === 'replace' ? top?.id : undefined, name: 'Топ от Claude' });
      onSaved(r.top, r.missed);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal onClose={onClose} label="Ответ Claude">
      <h2 className="h3">Вставь ответ Claude</h2>
      <p className="muted" style={{ margin: 0, fontSize: 15 }}>Нужен пронумерованный список: «1. Название — почему». Тайтлы найдём в каталоге.</p>
      <textarea className="field" rows={10} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={'1. Фрирен — спокойное путешествие…\n2. …'} style={{ resize: 'vertical' }} />
      {top ? (
        <div className="seg" role="radiogroup" aria-label="Куда сохранить" style={{ alignSelf: 'flex-start' }}>
          <button role="radio" aria-checked={mode === 'replace'} onClick={() => setMode('replace')} style={{ height: 34, fontSize: 14 }}>Заменить «{top.name.length > 18 ? top.name.slice(0, 16) + '…' : top.name}»</button>
          <button role="radio" aria-checked={mode === 'new'} onClick={() => setMode('new')} style={{ height: 34, fontSize: 14 }}>Новый топ</button>
        </div>
      ) : null}
      {err ? <div className="err" style={{ fontSize: 15 }}>{err}</div> : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="muted" style={{ marginRight: 'auto', fontSize: 14 }}>{n ? `Нашёл пунктов: ${n}` : ''}</span>
        <button className="btn ghost sm" onClick={onClose}>Отмена</button>
        <button className="btn primary sm" disabled={!n || busy} onClick={save}>{busy ? 'Ищу в каталоге…' : 'Сохранить'}</button>
      </div>
    </Modal>
  );
}
