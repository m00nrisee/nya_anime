import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { FriendItem, FriendsPage, SocialIdentity, SocialMe } from '../../shared/social';
import { Avatar } from '../components/Avatar';
import { useConfirm } from '../components/ds';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ago, plural } from '../lib/format';
import './social.css';
import '../components/miniprofile.css';

type Dir = { items: (SocialIdentity & { avatar?: string | null; banner?: string | null })[]; nextCursor?: string | null };
type Tab = 'friends' | 'requests' | 'find' | 'taste';

export function PersonCard({ p, note, children }: { p: SocialIdentity & { avatar?: string | null; banner?: string | null }; note?: string; children?: React.ReactNode }) {
  // Баннер — как в мини-профиле; всплывающая карточка здесь не нужна (data-nocard)
  return (
    <div className="card lift row social-person has-banner" data-nocard="">
      <span className="sp-banner" aria-hidden="true">{p.banner ? <img src={p.banner} alt="" loading="lazy" decoding="async" /> : null}</span>
      <Link to={'/u/' + p.handle} className="row grow" style={{ gap: 12, minWidth: 0 }}>
        <Avatar a={{ displayName: p.displayName, avatar: p.avatar ?? null }} size={44} />
        <span className="grow col" style={{ minWidth: 0, gap: 2 }}>
          <strong style={{ overflowWrap: 'anywhere' }}>{p.displayName}</strong>
          <span className="muted" style={{ fontSize: 13 }}>@{p.handle}{note ? ' · ' + note : ''}</span>
        </span>
      </Link>
      {children ? <div className="row" style={{ gap: 6, flexShrink: 0 }}>{children}</div> : null}
    </div>
  );
}

/** Люди: друзья, заявки и поиск по открытым профилям. */
export default function People() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const tab: Tab = user ? ((sp.get('tab') as Tab) || 'friends') : 'find';
  const fr = useLoad(() => (user ? api.get<FriendsPage>('/api/friends') : Promise.resolve(null)), [user?.id]);
  const mine = useLoad(() => (user ? api.get<SocialMe>('/api/social/me') : Promise.resolve(null)), [user?.id]);
  const toast = useToast();
  const confirm = useConfirm();
  const act = async (handle: string, action: 'follow' | 'decline' | 'remove', name: string) => {
    if (action === 'remove' && !(await confirm({ title: `Удалить ${name} из друзей?`, text: 'Связь пропадёт у вас обоих.', ok: 'Удалить', danger: true }))) return;
    try {
      if (action === 'remove') await api.del(`/api/social/profiles/${handle}/follow`);
      else await api.post(`/api/social/profiles/${handle}/${action}`);
      fr.reload();
      window.dispatchEvent(new Event('nya:counts'));
      toast({ text: action === 'follow' ? 'Готово' : action === 'decline' ? 'Заявка отклонена' : 'Удалено из друзей', kind: 'success' });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const f = fr.data;
  const reqCount = (f?.incoming.length ?? 0);
  const tabs: [Tab, string, number | null][] = user ? [['friends', 'Друзья', f?.friends.length ?? null], ['requests', 'Заявки', reqCount || null], ['find', 'Найти людей', null], ['taste', 'Похожий вкус', null]] : [];
  return (
    <main className="wrap col" style={{ gap: 20, paddingBottom: 64 }}>
      <PageHead title="Люди" />
      {mine.data && !mine.data.profile?.enabled ? (
        <div className="c2-gate">
          <span className="c2-gate-ico"><I.user size={18} /></span>
          <span className="grow" style={{ fontSize: 14 }}><b>Создай профиль</b><br /><span className="muted">Чтобы добавлять друзей, писать комментарии и сообщения</span></span>
          <Link className="btn primary sm" to="/profile">Создать профиль</Link>
        </div>
      ) : null}
      {tabs.length ? (
        <div className="seg" role="tablist" aria-label="Разделы" style={{ alignSelf: 'flex-start' }}>
          {tabs.map(([k, l, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setSp(k === 'friends' ? {} : { tab: k }, { replace: true })}>{l}{n ? <span className={k === 'requests' ? 'tab-badge' : 'faint'}>{n}</span> : null}</button>)}
        </div>
      ) : null}
      {fr.error ? <ErrorBox text={fr.error} retry={fr.reload} /> : null}
      {tab === 'friends' && user ? (
        !f ? <Skeleton h={120} r={14} /> : f.friends.length ? (
          <div className="social-people">{f.friends.map((p) => (
            <PersonCard key={p.handle} p={p} note={'друзья ' + since(p)}>
              <Link className="icon-btn ghost" to={'/messages/' + p.handle} title="Написать" aria-label={'Написать ' + p.displayName}><I.chat size={16} /></Link>
              <button className="icon-btn ghost" title="Удалить из друзей" aria-label={'Удалить ' + p.displayName + ' из друзей'} onClick={() => act(p.handle, 'remove', p.displayName)}><I.x size={15} /></button>
            </PersonCard>
          ))}</div>
        ) : <div className="c2-empty"><I.users size={26} /><b>Друзей пока нет</b><span>Найди людей с похожим вкусом и добавь в друзья — их новости появятся в ленте</span><button className="btn primary sm" style={{ marginTop: 8 }} onClick={() => setSp({ tab: 'find' })}>Найти людей</button></div>
      ) : null}
      {tab === 'requests' && user ? (
        !f ? <Skeleton h={120} r={14} /> : (
          <div className="col" style={{ gap: 22 }}>
            <section className="col" style={{ gap: 10 }}>
              <h2 className="nt-day">Входящие · {f.incoming.length}</h2>
              {f.incoming.length ? <div className="social-people">{f.incoming.map((p) => (
                <PersonCard key={p.handle} p={p} note={ago(p.since)}>
                  <button className="btn primary sm" onClick={() => act(p.handle, 'follow', p.displayName)}><I.check size={14} />Принять</button>
                  <button className="btn ghost sm" onClick={() => act(p.handle, 'decline', p.displayName)}>Отклонить</button>
                </PersonCard>
              ))}</div> : <span className="faint" style={{ fontSize: 14 }}>Новых заявок нет</span>}
            </section>
            <section className="col" style={{ gap: 10 }}>
              <h2 className="nt-day">Исходящие · {f.outgoing.length}</h2>
              {f.outgoing.length ? <div className="social-people">{f.outgoing.map((p) => (
                <PersonCard key={p.handle} p={p} note={'отправлена ' + ago(p.since)}>
                  <button className="btn ghost sm" onClick={() => act(p.handle, 'remove', p.displayName).then(() => {})}>Отменить</button>
                </PersonCard>
              ))}</div> : <span className="faint" style={{ fontSize: 14 }}>Ты никому не отправлял(а) заявок</span>}
            </section>
          </div>
        )
      ) : null}
      {tab === 'find' ? <Find friends={f} onAdd={(h, n) => act(h, 'follow', n)} /> : null}
      {tab === 'taste' && user ? <TasteMatches compare={!!mine.data?.profile?.compareTaste && !!mine.data?.profile?.enabled} /> : null}
    </main>
  );
}

const since = (p: FriendItem) => ago(p.since);

type Match = { handle: string; displayName: string; avatar: string | null; percent: number; shared: string };
/** Люди с похожим вкусом: по общим оценкам, только среди тех, кто разрешил сравнение. */
function TasteMatches({ compare }: { compare: boolean }) {
  const [items, setItems] = useState<Match[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = async () => {
    setBusy(true); setErr('');
    try { setItems((await api.get<{ items: Match[] }>('/api/social/taste-matches')).items); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  if (!compare) return (
    <div className="c2-empty"><I.heart size={26} /><b>Включи сравнение вкусов</b><span>Похожих людей ищем по общим оценкам — только среди тех, кто сам разрешил сравнение. Включается в настройках профиля.</span><Link className="btn primary sm" style={{ marginTop: 8 }} to="/profile">Настроить профиль</Link></div>
  );
  return (
    <section className="col" style={{ gap: 12 }}>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>Сравниваем твои оценки с оценками других — нужно хотя бы 10 общих оценённых тайтлов. Процент округлён до десятков, чужие оценки не раскрываются.</p>
      {items === null ? <button className="btn primary" style={{ alignSelf: 'flex-start' }} aria-busy={busy} onClick={load}><I.users size={15} />Найти похожих</button> : null}
      {err ? <div className="notice-err">{err}</div> : null}
      {items && !items.length ? <div className="c2-empty"><I.users size={26} /><b>Пока никого</b><span>Оцени больше тайтлов в трекере — совпадения появятся, когда наберётся 10 общих оценок.</span></div> : null}
      {items?.length ? <div className="social-people">{items.map((p) => (
        <PersonCard key={p.handle} p={p} note={'общих оценок ' + p.shared}>
          <span className={'taste-pct' + (p.percent >= 80 ? ' hi' : p.percent >= 60 ? ' mid' : '')} title="Совпадение вкусов">{p.percent}%</span>
        </PersonCard>
      ))}</div> : null}
    </section>
  );
}

function Find({ friends, onAdd }: { friends: FriendsPage | null; onAdd: (handle: string, name: string) => void }) {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const dir = useLoad(() => api.get<Dir>('/api/social/discover?q=' + encodeURIComponent(search)), [search]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const more = async () => {
    const after = dir.data?.nextCursor;
    if (!after) return;
    setBusy(true);
    try {
      const r = await api.get<Dir>('/api/social/discover?q=' + encodeURIComponent(search) + '&after=' + encodeURIComponent(after));
      dir.setData((d) => d && { items: [...d.items, ...r.items.filter((x) => !d.items.some((y) => y.handle === x.handle))], nextCursor: r.nextCursor ?? null });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const state = (h: string) => friends?.friends.some((x) => x.handle === h) ? 'friend' : friends?.outgoing.some((x) => x.handle === h) ? 'sent' : friends?.incoming.some((x) => x.handle === h) ? 'incoming' : null;
  return (
    <section className="col" style={{ gap: 14 }}>
      <form className="row" style={{ gap: 8, flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
        <label className="search-inline-field" style={{ width: 320 }}><I.search size={15} /><input value={q} maxLength={40} placeholder="Псевдоним или имя" aria-label="Поиск людей" onChange={(e) => setQ(e.target.value)} /></label>
        <button className="btn ghost sm" disabled={q.trim().length === 1}>Найти</button>
      </form>
      {dir.error ? <ErrorBox text={dir.error} retry={dir.reload} /> : null}
      {dir.loading && !dir.data ? <Skeleton h={120} r={14} /> : null}
      {dir.data && !dir.data.items.length ? <div className="empty">Никого не нашлось</div> : null}
      <div className="social-people">{dir.data?.items.map((p) => {
        const st = state(p.handle);
        return (
          <PersonCard key={p.handle} p={p}>
            {user && p.handle !== undefined ? (
              st === 'friend' ? <span className="chip green"><I.check size={12} />друзья</span>
                : st === 'sent' ? <span className="chip">заявка отправлена</span>
                  : <button className="btn ghost sm" onClick={() => onAdd(p.handle, p.displayName)}><I.plus size={13} />{st === 'incoming' ? 'Принять' : 'В друзья'}</button>
            ) : null}
          </PersonCard>
        );
      })}</div>
      {dir.data?.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center' }} aria-busy={busy} onClick={more}>Показать ещё</button> : null}
      <span className="faint" style={{ fontSize: 12 }}>Показываются открытые профили. {plural(dir.data?.items.length ?? 0, 'Найден', 'Найдено', 'Найдено')} {dir.data?.items.length ?? 0}.</span>
    </section>
  );
}
