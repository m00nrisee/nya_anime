import { useEffect, useMemo, useState } from 'react';
import { BrandIcon } from '../components/BrandIcon';
import { Link } from 'react-router-dom';
import type { DmPolicy, ListPrefs, ListsAudience, ListSort } from '../../shared/community';
import { BIO_MAX, DEFAULT_LIST_PREFS, DM_POLICY_LABEL, EMPTY_LINKS, LINK_SERVICES, LIST_SORT_LABEL, LISTS_AUDIENCE_LABEL, pikucoParts, pikucoValue } from '../../shared/community';
import type { SocialMe, SocialSettings } from '../../shared/social';
import type { Status } from '../../shared/types';
import { STATUS_LABEL, STATUS_ORDER } from '../../shared/types';
import { AvatarField, BannerField } from '../components/AvatarEditor';
import { MiniCardSettings } from './SettingsMiniCard';
import { Checkbox, RadioCards, Select, Toggle, useConfirm } from '../components/ds';
import { PageHead, SectionNav } from '../components/layout';
import { TimezoneSelect } from '../components/TimezoneSelect';
import { ErrorBox, I, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import './social.css';

const EMPTY: SocialSettings = { handle: '', displayName: '', enabled: true, showStats: true, compareTaste: false, moderated: false, bio: '', avatar: null, showLists: true, dmPolicy: 'all', listsAudience: 'all', listPrefs: DEFAULT_LIST_PREFS, banner: null, links: EMPTY_LINKS, showOnline: true };
const AUDIENCE_SUB: Record<ListsAudience, string> = { all: 'Видно любому посетителю', auth: 'Только тем, кто вошёл в аккаунт', mutual: 'Только тем, кто у тебя в друзьях', none: 'Списки видишь только ты' };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Настройки публичного профиля: всё, что видят другие, — в одном месте. */
export default function ProfileSettings() {
  const r = useLoad(() => api.get<SocialMe>('/api/social/me'), []);
  const [f, setF] = useState<SocialSettings>(EMPTY);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const saved = useMemo(() => (r.data?.profile ? { ...EMPTY, ...r.data.profile } : EMPTY), [r.data]);
  useEffect(() => setF(saved), [saved]);
  const isNew = !!r.data && !r.data.profile;
  const dirty = !!r.data && !isNew && !same({ ...f, avatar: null, banner: null }, { ...saved, avatar: null, banner: null });
  const set = <K extends keyof SocialSettings>(k: K, v: SocialSettings[K]) => setF((x) => ({ ...x, [k]: v }));
  const prefs = f.listPrefs ?? DEFAULT_LIST_PREFS;
  const setPrefs = (p: Partial<ListPrefs>) => set('listPrefs', { ...prefs, ...p });
  const save = async () => {
    setBusy(true);
    try {
      const d = await api.put<SocialMe>('/api/social/me', { handle: f.handle, displayName: f.displayName, enabled: f.enabled, showStats: f.showStats, compareTaste: f.compareTaste, bio: f.bio ?? '', dmPolicy: f.dmPolicy ?? 'all', listsAudience: f.listsAudience ?? 'all', listPrefs: prefs, links: f.links ?? EMPTY_LINKS, showOnline: f.showOnline ?? true });
      r.setData(() => d);
      window.dispatchEvent(new Event('nya:counts'));
      toast({ text: isNew ? 'Профиль создан' : 'Изменения сохранены', kind: 'success' });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const unblock = async (key: string, name: string) => {
    if (!(await confirm({ title: `Разблокировать ${name}?`, text: 'Вы снова сможете видеть комментарии друг друга и переписываться.', ok: 'Разблокировать' }))) return;
    try { await api.del('/api/social/blocks/' + encodeURIComponent(key)); r.reload(); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const onAvatar = (url: string | null) => {
    set('avatar', url);
    r.setData((d) => (d && d.profile ? { ...d, profile: { ...d.profile, avatar: url } } : d));
    window.dispatchEvent(new Event('nya:counts'));
    toast({ text: url ? 'Аватарка обновлена' : 'Аватарка удалена', kind: 'success' });
  };
  const locked = busy || f.moderated;
  const off = locked || !f.enabled;
  const nav = [
    { id: 'p-main', icon: <I.user size={15} />, label: 'Профиль' },
    { id: 'p-card', icon: <I.users size={15} />, label: 'Мини-профиль' },
    { id: 'p-links', icon: <I.external size={15} />, label: 'Ссылки' },
    { id: 'p-time', icon: <I.clock size={15} />, label: 'Часовой пояс' },
    { id: 'p-lists', icon: <I.list size={15} />, label: 'Списки' },
    { id: 'p-privacy', icon: <I.lock size={15} />, label: 'Приватность' },
    { id: 'p-widget', icon: <I.image size={15} />, label: 'Виджет' },
    ...(r.data?.blocked.length ? [{ id: 'p-blocked', icon: <I.eyeOff size={15} />, label: 'Заблокированные', count: r.data.blocked.length }] : []),
  ];
  return (
    <main className="wrap col" style={{ gap: 18, paddingBottom: dirty ? 120 : 64 }}>
      <PageHead title={isNew ? 'Новый профиль' : 'Настройки профиля'} side={r.data?.profile?.enabled && !r.data.profile.moderated ? <Link className="btn ghost sm" to={'/u/' + r.data.profile.handle}><I.eye size={15} />Как видят другие</Link> : null} />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !r.data ? <Skeleton h={400} r={16} /> : null}
      {r.data ? (
        <div className="rail-layout">
          <aside className="rail-side"><SectionNav variant="rail" title="Разделы" items={nav} /></aside>
          <div className="col" style={{ gap: 18, minWidth: 0 }}>
          {f.moderated ? <div className="notice-err"><I.lock size={16} />Профиль скрыт модератором: изменить его нельзя.</div> : null}
          <form id="p-main" className="anchor set-card" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <SetHead icon={<I.user size={18} />} title="Профиль" sub="Как тебя видят в комментариях, сообщениях и на странице профиля" />
            <AvatarField avatar={f.avatar ?? null} name={f.displayName || f.handle} disabled={locked} onChange={onAvatar} />
            <div className="set-block">
              <span className="set-label">Баннер профиля</span>
              <BannerField banner={f.banner ?? null} disabled={locked} onChange={(url) => { set('banner', url); r.setData((d) => (d && d.profile ? { ...d, profile: { ...d.profile, banner: url } } : d)); toast({ text: url ? 'Баннер обновлён' : 'Баннер убран', kind: 'success' }); }} />
            </div>
            <div className="set-grid">
              <label className="lbl">Псевдоним
                <span className="field-prefix"><span aria-hidden="true">@</span><input className="field" value={f.handle} disabled={locked} placeholder="moonrise" required minLength={3} maxLength={24} pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]{2,23}" onChange={(e) => set('handle', e.target.value)} /></span>
                <span className="field-hint">Латиница, цифры, «-» и «_». Адрес профиля: /u/{f.handle || 'псевдоним'}</span>
              </label>
              <label className="lbl">Имя на сайте
                <input className="field" value={f.displayName} disabled={locked} required maxLength={40} placeholder="Как к тебе обращаться" onChange={(e) => set('displayName', e.target.value)} />
              </label>
            </div>
            <label className="lbl"><span className="row" style={{ gap: 6 }}>О себе<span className="field-count">{(f.bio ?? '').length} / {BIO_MAX}</span></span>
              <textarea className="field" rows={3} maxLength={BIO_MAX} disabled={locked} value={f.bio ?? ''} placeholder="Что любишь смотреть, любимые студии и жанры" onChange={(e) => set('bio', e.target.value)} />
            </label>
            {isNew ? <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={locked} aria-busy={busy}>Создать профиль</button> : null}
          </form>

          <MiniCardSettings profile={r.data.profile} head={<SetHead icon={<I.users size={17} />} title="Мини-профиль" sub="Карточка, которая появляется, когда наводят на твоё имя в комментариях, ленте и сообщениях" />} />

          <section id="p-links" className="anchor set-card">
            <SetHead icon={<I.external size={17} />} title="Ссылки" sub="Покажутся иконками в профиле. Скрытые ссылки сохраняются, но никто их не видит." />
            <div className="links-grid">
              {LINK_SERVICES.map((sv) => {
                const links = f.links ?? EMPTY_LINKS;
                const hidden = links.hidden.includes(sv.id);
                const val = links.values[sv.id] ?? '';
                const bad = !!val && !sv.re.test(val.replace(/^@/, ''));
                return (
                  <div key={sv.id} className="link-row">
                    <span className={'link-ico s-' + sv.id} aria-hidden="true"><BrandIcon id={sv.id} size={18} /></span>
                    <label className="lbl grow">{sv.label}
                      {sv.id === 'pikuco' ? (() => {
                        // Ссылка и ник отдельно: в адресе профиля Pikuco бывает номер, а подписать хочется ником
                        const pk = pikucoParts(val), put = (url: string, nick: string) => set('links', { ...links, values: { ...links.values, pikuco: pikucoValue(url, nick) } });
                        return (
                          <span className="pk-pair">
                            <input className="field" value={pk.url} disabled={off} placeholder="https://pikuco.ru/…" aria-invalid={bad} maxLength={120} inputMode="url"
                              onChange={(e) => put(e.target.value.trim(), pk.nick)} />
                            <input className="field" value={pk.nick} disabled={off} placeholder="ник для подписи" aria-label="Ник в Pikuco для подписи" maxLength={40}
                              onChange={(e) => put(pk.url, e.target.value.replace(/\s/g, ''))} />
                          </span>
                        );
                      })() : (
                        <input className="field" value={val} disabled={off} placeholder={sv.placeholder} aria-invalid={bad} maxLength={sv.max ?? 50}
                          onChange={(e) => set('links', { ...links, values: { ...links.values, [sv.id]: e.target.value } })} />
                      )}
                      {bad ? <span className="field-hint err">Проверь написание</span> : null}
                    </label>
                    <button type="button" className={'icon-btn' + (hidden ? '' : ' ghost')} disabled={off || !val} aria-pressed={hidden} title={hidden ? 'Скрыта — показать в профиле' : 'Видна — скрыть из профиля'}
                      onClick={() => set('links', { ...links, hidden: hidden ? links.hidden.filter((x) => x !== sv.id) : [...links.hidden, sv.id] })}>
                      {hidden ? <I.eyeOff size={16} /> : <I.eye size={16} />}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section id="p-time" className="anchor set-card">
            <SetHead icon={<I.globe size={18} />} title="Часовой пояс" sub="Сохраняется сразу" />
            <TimezoneSelect />
          </section>

          <section id="p-lists" className="anchor set-card">
            <SetHead icon={<I.list size={16} />} title="Списки в профиле" sub="Кто видит твои списки, какие из них и в каком виде"
              action={<button type="button" className="btn ghost xs" disabled={off || (same(prefs, DEFAULT_LIST_PREFS) && f.listsAudience === 'all')} onClick={() => { set('listPrefs', DEFAULT_LIST_PREFS); set('listsAudience', 'all'); }}><I.refresh size={13} />Стандартные</button>} />
            <div className="set-block">
              <span className="set-label">Кто видит</span>
              <RadioCards<ListsAudience> label="Кто видит списки" value={f.listsAudience ?? 'all'} disabled={off} onChange={(v) => set('listsAudience', v)}
                options={(Object.keys(LISTS_AUDIENCE_LABEL) as ListsAudience[]).map((k) => ({ value: k, title: LISTS_AUDIENCE_LABEL[k], sub: AUDIENCE_SUB[k] }))} />
            </div>
            <div className="set-block">
              <span className="set-label">Какие списки показывать</span>
              <div className="set-checks">
                {STATUS_ORDER.map((s: Status) => (
                  <Checkbox key={s} label={STATUS_LABEL[s]} checked={!prefs.hidden.includes(s)} disabled={off || f.listsAudience === 'none'}
                    onChange={(v) => setPrefs({ hidden: v ? prefs.hidden.filter((x) => x !== s) : [...prefs.hidden, s] })} />
                ))}
              </div>
              <span className="field-hint">Скрытые списки видишь только ты. Оценки не показываются никогда.</span>
            </div>
            <div className="set-grid">
              <div className="set-block">
                <span className="set-label">Порядок</span>
                <Select<ListSort> label="Порядок в списках" value={prefs.sort} disabled={off} block onChange={(v) => setPrefs({ sort: v })}
                  options={(Object.keys(LIST_SORT_LABEL) as ListSort[]).map((k) => ({ value: k, label: LIST_SORT_LABEL[k] }))} />
              </div>
              <div className="set-block">
                <span className="set-label">Вид</span>
                <div className="seg" role="radiogroup" aria-label="Вид списков" style={{ alignSelf: 'flex-start' }}>
                  {([['grid', 'Постеры'], ['list', 'Строки']] as const).map(([v, l]) => (
                    <button key={v} type="button" role="radio" aria-checked={prefs.view === v} disabled={off} onClick={() => setPrefs({ view: v })}>{v === 'grid' ? <I.grid size={13} /> : <I.list size={13} />}{l}</button>
                  ))}
                </div>
              </div>
            </div>
            <Toggle on={prefs.favorites} disabled={off || f.listsAudience === 'none'} onChange={(v) => setPrefs({ favorites: v })} label="Блок «Любимое»" sub="Досмотренные тайтлы с твоими самыми высокими оценками — без самих оценок. Нужна открытая статистика." />
          </section>

          <section id="p-privacy" className="anchor set-card">
            <SetHead icon={<I.lock size={17} />} title="Приватность и общение" />
            <div className="col">
              <Toggle on={f.enabled} disabled={locked} onChange={(v) => set('enabled', v)} label="Профиль открыт" sub="Нужен, чтобы писать комментарии и сообщения. Закрытый профиль никто не видит." />
              <Toggle on={f.showStats} disabled={off} onChange={(v) => set('showStats', v)} label="Показывать статистику" sub="Счётчики, жанры, время по форматам, распределение оценок (без тайтлов), активность и достижения" />
              <Toggle on={f.showOnline ?? true} disabled={off} onChange={(v) => set('showOnline', v)} label="Показывать, когда я на сайте" sub="«В сети» или «был(а) 2 часа назад» и серия дней подряд" />
              <Toggle on={f.compareTaste} disabled={off} onChange={(v) => set('compareTaste', v)} label="Сравнение вкусов" sub="Другие увидят, насколько ваши оценки похожи — приблизительно, без самих оценок" />
            </div>
            <div className="set-block">
              <span className="set-label">Кто может писать мне</span>
              <Select<DmPolicy> label="Кто может писать в личные сообщения" value={f.dmPolicy ?? 'all'} disabled={off} block onChange={(v) => set('dmPolicy', v)}
                options={(Object.keys(DM_POLICY_LABEL) as DmPolicy[]).map((k) => ({ value: k, label: DM_POLICY_LABEL[k] }))} />
            </div>
            <span className="field-hint"><I.lock size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />Логин, Telegram и сами оценки не публикуются никогда.</span>
          </section>

          <WidgetCard profile={r.data.profile} />

          {r.data.blocked.length ? (
            <section id="p-blocked" className="anchor set-card">
              <SetHead icon={<I.x size={17} />} title="Заблокированные" sub="Не видят твои комментарии и не могут писать тебе" />
              <div className="col" style={{ gap: 2 }}>
                {r.data.blocked.map((p) => (
                  <div key={p.blockKey} className="set-row">
                    <span style={{ fontSize: 14, overflowWrap: 'anywhere' }}><b>{p.displayName}</b> <span className="faint">@{p.handle}</span></span>
                    <button type="button" className="btn ghost xs" onClick={() => unblock(p.blockKey, p.displayName)}>Разблокировать</button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {dirty ? (
            <div className="savebar" role="region" aria-label="Несохранённые изменения">
              <span className="row" style={{ gap: 8 }}><span className="savebar-dot" aria-hidden="true" />Есть несохранённые изменения</span>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="btn ghost sm" disabled={busy} onClick={() => setF(saved)}>Отменить</button>
                <button type="button" className="btn primary sm" disabled={locked} aria-busy={busy} onClick={save}>Сохранить</button>
              </div>
            </div>
          ) : null}
          </div>
        </div>
      ) : null}
    </main>
  );
}

/** Картинка-виджет со статистикой для форумов, блогов и соцсетей. */
function WidgetCard({ profile }: { profile: SocialSettings | null }) {
  const toast = useToast();
  const ready = !!profile && profile.enabled && profile.showStats && !profile.moderated;
  const src = ready ? `${location.origin}/api/widget/${profile!.handle}.svg` : '';
  const page = ready ? `${location.origin}/u/${profile!.handle}` : '';
  const snippets: [string, string][] = ready ? [
    ['Ссылка на картинку', src],
    ['Markdown', `[![Nya Anime](${src})](${page})`],
    ['HTML', `<a href="${page}"><img src="${src}" alt="Nya Anime" width="480"></a>`],
    ['BBCode (форумы)', `[url=${page}][img]${src}[/img][/url]`],
  ] : [];
  const copy = async (v: string) => { try { await navigator.clipboard.writeText(v); toast('Скопировано'); } catch { toast('Не получилось скопировать'); } };
  return (
    <section id="p-widget" className="anchor set-card">
      <SetHead icon={<I.image size={17} />} title="Виджет для форумов и соцсетей" sub="Картинка со статистикой обновляется сама, примерно раз в 10 минут" />
      {ready ? (
        <>
          <img className="wd-preview" src={src} alt="Предпросмотр виджета" width={480} loading="lazy" />
          <div className="col" style={{ gap: 8 }}>
            {snippets.map(([label, v]) => (
              <div key={label} className="col" style={{ gap: 4 }}>
                <span className="set-label">{label}</span>
                <div className="wd-code"><code>{v}</code><button type="button" className="btn ghost sm" onClick={() => void copy(v)}><I.copy size={14} />Копировать</button></div>
              </div>
            ))}
          </div>
          <span className="field-hint">«Смотрю сейчас» показывается, только если списки открыты всем. Чтобы убрать виджет — выключи статистику или закрой профиль.</span>
        </>
      ) : (
        <p className="muted" style={{ margin: 0 }}>Виджет работает, когда профиль открыт и включено «Показывать статистику». Сохрани эти настройки — и здесь появится картинка и код для вставки.</p>
      )}
    </section>
  );
}

function SetHead({ icon, title, sub, action }: { icon: React.ReactNode; title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="set-head">
      <span className="set-ico" aria-hidden="true">{icon}</span>
      <div className="col grow" style={{ gap: 2 }}>
        <h2 className="h3" style={{ fontSize: 17 }}>{title}</h2>
        {sub ? <span className="faint" style={{ fontSize: 13 }}>{sub}</span> : null}
      </div>
      {action}
    </div>
  );
}
