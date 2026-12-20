// Инструменты модерации: блокировки, фильтр слов, журнал действий, ошибки браузера.
import { useState } from 'react';
import { api } from '../lib/api';
import { ago, plural } from '../lib/format';
import { useToast } from './ui';

type Ban = { id: number; login: string; handle: string | null; until: number; reason: string | null };
type LogItem = { id: number; action: string; target: string | null; note: string | null; createdAt: number; admin: string | null };
type ErrItem = { hash: string; message: string; stack: string | null; path: string | null; ua: string | null; count: number; firstAt: number; lastAt: number };

const ACTION: Record<string, string> = {
  ban: 'ограничил(а) публикации', unban: 'снял(а) ограничение', 'stopwords:add': 'добавил(а) слова в фильтр', 'stopwords:remove': 'убрал(а) слова из фильтра',
  'errors:clear': 'очистил(а) ошибки', 'comment:hide': 'скрыл(а) комментарий', 'comment:restore': 'вернул(а) комментарий', 'comment:dismiss': 'отклонил(а) жалобу',
  'message:hide': 'удалил(а) сообщение', 'message:dismiss': 'отклонил(а) жалобу', 'post:hide': 'скрыл(а) публикацию', 'post:restore': 'вернул(а) публикацию', 'post:dismiss': 'вернул(а) публикацию',
  'profile:hide': 'скрыл(а) профиль', 'profile:restore': 'вернул(а) профиль', 'profile:dismiss': 'отклонил(а) жалобу на профиль',
};
const dateRu = (t: number) => new Date(t * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

function Block({ title, sub, onLoad, loaded, busy, children }: { title: string; sub: string; onLoad: () => void; loaded: boolean; busy: boolean; children: React.ReactNode }) {
  return (
    <section className="card col" style={{ padding: 22, gap: 12 }}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="col grow" style={{ gap: 2 }}><h2 className="h3">{title}</h2><span className="faint" style={{ fontSize: 13 }}>{sub}</span></div>
        <button className="btn ghost sm" disabled={busy} onClick={onLoad}>{loaded ? 'Обновить' : 'Загрузить'}</button>
      </div>
      {children}
    </section>
  );
}

function Bans() {
  const toast = useToast();
  const [items, setItems] = useState<Ban[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState('');
  const [days, setDays] = useState(3);
  const [reason, setReason] = useState('');
  const load = async () => { setBusy(true); try { setItems((await api.get<{ items: Ban[] }>('/api/admin/bans')).items); } catch (e: any) { toast(e.message); } finally { setBusy(false); } };
  const apply = async (who: string, d: number, why = '') => {
    setBusy(true);
    try { await api.post('/api/admin/bans', { target: who, days: d, reason: why }); toast(d ? 'Публикации ограничены' : 'Ограничение снято'); setTarget(''); setReason(''); await load(); } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <Block title="Ограничения публикаций" sub="Человек не может писать комментарии, сообщения, новости и в клубах. Трекер и чтение остаются." onLoad={load} loaded={!!items} busy={busy}>
      <form className="row" style={{ gap: 8, flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); void apply(target, days, reason); }}>
        <input className="field" style={{ flex: '1 1 160px' }} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="@псевдоним или логин" aria-label="Кого ограничить" maxLength={40} required />
        <select className="field" style={{ flex: '0 0 120px' }} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Срок">
          {[1, 3, 7, 30, 365].map((d) => <option key={d} value={d}>{d} {plural(d, 'день', 'дня', 'дней')}</option>)}
        </select>
        <input className="field" style={{ flex: '2 1 200px' }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Причина — её увидит человек" aria-label="Причина" maxLength={200} />
        <button className="btn primary sm" disabled={busy || target.trim().length < 2}>Ограничить</button>
      </form>
      {items?.length === 0 ? <p className="muted" style={{ margin: 0 }}>Сейчас никто не ограничен</p> : null}
      {items?.map((b) => (
        <div key={b.id} className="row mod-row">
          <span className="grow">{b.handle ? '@' + b.handle : b.login} · до {dateRu(b.until)}{b.reason ? ` · ${b.reason}` : ''}</span>
          <button className="btn ghost xs" disabled={busy} onClick={() => apply(b.handle ?? b.login, 0)}>Снять</button>
        </div>
      ))}
    </Block>
  );
}

function StopWords() {
  const toast = useToast();
  const [items, setItems] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const load = async () => { setBusy(true); try { setItems((await api.get<{ items: { word: string }[] }>('/api/admin/stop-words')).items.map((w) => w.word)); } catch (e: any) { toast(e.message); } finally { setBusy(false); } };
  const send = async (words: string[] | string, remove = false) => {
    setBusy(true);
    try { await api.post('/api/admin/stop-words', { words, remove }); setText(''); await load(); } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <Block title="Фильтр слов" sub="Публикацию с таким словом нельзя отправить. Слово ловится в начале слова: «спам» поймает и «спамер». Регистр и ё не важны." onLoad={load} loaded={!!items} busy={busy}>
      <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <input className="field grow" value={text} onChange={(e) => setText(e.target.value)} placeholder="Слова через запятую" aria-label="Новые слова" maxLength={2000} />
        <button className="btn primary sm" disabled={busy || text.trim().length < 2}>Добавить</button>
      </form>
      {items ? (
        items.length ? (
          <details>
            <summary className="link" style={{ cursor: 'pointer' }}>Показать список ({items.length})</summary>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
              {items.map((w) => <button key={w} className="chip" disabled={busy} onClick={() => send([w], true)} title="Убрать из фильтра">{w} ×</button>)}
            </div>
          </details>
        ) : <p className="muted" style={{ margin: 0 }}>Список пуст</p>
      ) : null}
    </Block>
  );
}

function ModLog() {
  const toast = useToast();
  const [items, setItems] = useState<LogItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => { setBusy(true); try { setItems((await api.get<{ items: LogItem[] }>('/api/admin/mod-log')).items); } catch (e: any) { toast(e.message); } finally { setBusy(false); } };
  return (
    <Block title="Журнал модерации" sub="Последние 100 действий модераторов. Хранится год." onLoad={load} loaded={!!items} busy={busy}>
      {items?.length === 0 ? <p className="muted" style={{ margin: 0 }}>Пока пусто</p> : null}
      {items?.map((x) => (
        <div key={x.id} className="mod-line faint">
          <b style={{ color: 'var(--text)' }}>@{x.admin ?? '—'}</b> {ACTION[x.action] ?? x.action}{x.target ? ` · ${x.target}` : ''}{x.note ? ` · ${x.note}` : ''} · {ago(x.createdAt)}
        </div>
      ))}
    </Block>
  );
}

function ClientErrors() {
  const toast = useToast();
  const [items, setItems] = useState<ErrItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => { setBusy(true); try { setItems((await api.get<{ items: ErrItem[] }>('/api/admin/errors')).items); } catch (e: any) { toast(e.message); } finally { setBusy(false); } };
  const clear = async () => { setBusy(true); try { await api.post('/api/admin/errors/clear', {}); await load(); } catch (e: any) { toast(e.message); } finally { setBusy(false); } };
  return (
    <Block title="Ошибки в браузерах" sub="Анонимные отчёты: текст ошибки, страница, тип браузера. Старше двух недель удаляются." onLoad={load} loaded={!!items} busy={busy}>
      {items?.length === 0 ? <p className="muted" style={{ margin: 0 }}>Ошибок нет</p> : null}
      {items?.map((x) => (
        <details key={x.hash} className="mod-row">
          <summary style={{ cursor: 'pointer', overflowWrap: 'anywhere' }}><b>{x.count}×</b> {x.message}</summary>
          <span className="faint" style={{ fontSize: 12 }}>{x.path ?? '—'} · {x.ua ?? '—'} · впервые {ago(x.firstAt)}, последний раз {ago(x.lastAt)}</span>
          {x.stack ? <pre className="mod-stack">{x.stack}</pre> : null}
        </details>
      ))}
      {items?.length ? <div><button className="btn ghost sm danger" disabled={busy} onClick={clear}>Очистить всё</button></div> : null}
    </Block>
  );
}

export function ModTools() {
  return (<><Bans /><StopWords /><ModLog /><ClientErrors /></>);
}
