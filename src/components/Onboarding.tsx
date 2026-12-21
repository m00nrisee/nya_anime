// Окно знакомства после регистрации: на весь экран, поверх сайта. Можно пропустить целиком или по шагам.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { SocialMe } from '../../shared/social';
import type { RemoteItem } from '../../shared/importing';
import { ACCENTS, type Accent, type Theme } from '../../shared/uiPrefs';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { plural } from '../lib/format';
import { setPrefs, usePrefs } from '../lib/prefs';
import { saveStep, savedStep, setWelcome } from '../lib/welcome';
import { AvatarField, BannerField } from './AvatarEditor';
import { Toggle } from './ds';
import { I, Poster, Skeleton, useToast } from './ui';
import { BulkImport, RemoteImport, type YummyLoaded } from '../pages/ImportList';
import './onboarding.css';

type Card = { id: number; url: string; title: string; poster: string | null };
type Shiki = { configured: boolean; link: null | { nickname: string } };
type Form = { displayName: string; handle: string; enabled: boolean; bio: string; avatar: string | null; banner: string | null };

const STEPS = [
  { key: 'profile', label: 'Профиль', icon: I.user },
  { key: 'style', label: 'Оформление', icon: I.palette },
  { key: 'links', label: 'Подключения', icon: I.link },
  { key: 'taste', label: 'Вкусы', icon: I.heart },
  { key: 'done', label: 'Старт', icon: I.sparkle },
] as const;
const HANDLE_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,23}$/;
const suggestHandle = (login: string) => { const h = login.replace(/[^a-zA-Z0-9_-]/g, '').replace(/^[_-]+/, '').slice(0, 24); return h.length >= 3 ? h : ''; };
const THEMES: { value: Theme; title: string; sub: string; bg: string; fg: string }[] = [
  { value: 'dark', title: 'Тёмная', sub: 'Мягкий вечерний фон', bg: '#17141f', fg: '#f4f1fa' },
  { value: 'oled', title: 'OLED', sub: 'Чистый чёрный, бережёт батарею', bg: '#000', fg: '#f4f1fa' },
  { value: 'light', title: 'Светлая', sub: 'Для дня и яркого экрана', bg: '#f6f3fb', fg: '#1d1828' },
  { value: 'system', title: 'Как в системе', sub: 'Переключается сама', bg: 'linear-gradient(135deg,#17141f 50%,#f6f3fb 50%)', fg: '#f4f1fa' },
];

export default function Onboarding() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [step, setStepRaw] = useState(savedStep);
  const [posters, setPosters] = useState<Card[] | null>(null);
  const [form, setForm] = useState<Form>({ displayName: user?.name || '', handle: suggestHandle(user?.login || ''), enabled: true, bio: '', avatar: null, banner: null });
  const [hadProfile, setHadProfile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [marked, setMarked] = useState<Record<number, boolean>>({});
  const [imported, setImported] = useState(false);
  const [shiki, setShiki] = useState<Shiki | null>(null);
  const setStep = (n: number) => { setStepRaw(n); saveStep(n); setErr(''); document.querySelector('.ob-scroll')?.scrollTo({ top: 0 }); };
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    api.get<{ items: Card[] }>('/api/anime/catalog?sort=popular&limit=24').then((r) => setPosters(r.items)).catch(() => setPosters([]));
    api.get<SocialMe>('/api/social/me').then((r) => {
      if (!r.profile) return;
      setHadProfile(true);
      setForm((f) => ({ ...f, displayName: r.profile!.displayName, handle: r.profile!.handle, enabled: r.profile!.enabled, bio: r.profile!.bio ?? '', avatar: r.profile!.avatar ?? null, banner: r.profile!.banner ?? null }));
    }).catch(() => {});
    api.get<Shiki>('/api/shikimori').then(setShiki).catch(() => setShiki(null));
    // Сайт под окном не прокручивается
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const finish = (to?: string) => { setWelcome('done'); if (to) nav(to); };
  const markedCount = Object.values(marked).filter(Boolean).length;

  const saveProfile = async () => {
    const handle = form.handle.trim(), displayName = form.displayName.trim();
    if (!handle && !hadProfile) { setStep(1); return; }
    if (!HANDLE_RE.test(handle)) { setErr('Псевдоним: от 3 до 24 латинских букв, цифр, «_» или «-»'); return; }
    if (!displayName) { setErr('Напиши имя — его увидят в комментариях'); return; }
    setSaving(true);
    try {
      await api.put<SocialMe>('/api/social/me', { handle, displayName, enabled: form.enabled, showStats: true, compareTaste: false, bio: form.bio.trim() });
      setHadProfile(true);
      setStep(1);
    } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
  };

  const next = () => { if (step === 0) void saveProfile(); else if (step < 4) setStep(step + 1); else finish('/'); };
  const Cur = STEPS[step];

  return (
    <div className="ob" role="dialog" aria-modal="true" aria-labelledby="ob-title">
      <Wall posters={posters} />
      <div className="ob-frame">
        <header className="ob-top">
          <span className="ob-logo">Nya<i>.</i></span>
          <ol className="ob-steps" aria-label="Шаги знакомства">
            {STEPS.map((s, i) => (
              <li key={s.key} className={i === step ? 'cur' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
                <button type="button" onClick={() => i < step && setStep(i)} disabled={i > step} aria-label={`${i + 1}. ${s.label}`}>
                  <span className="ob-dot">{i < step ? <I.check size={12} /> : i + 1}</span><span className="ob-step-l">{s.label}</span>
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="ob-skip" onClick={() => finish()}>Пропустить знакомство</button>
        </header>

        <div className="ob-scroll">
          <div className={'ob-body' + (step === 3 ? ' wide' : '')}>
            <section className="ob-main" key={step}>
              <span className="ob-kicker"><Cur.icon size={14} />Шаг {step + 1} из {STEPS.length}</span>
              {step === 0 ? (
                <>
                  <h1 id="ob-title">Привет{user?.name ? `, ${user.name}` : ''}! Давай оформим твою страницу</h1>
                  <p className="ob-lead">Профиль нужен, чтобы оставлять комментарии, дружить, советовать тайтлы и показывать свою статистику. Всё можно поменять потом.</p>
                  <div className="ob-fields">
                    <label className="ob-field"><span>Имя на сайте</span><input className="field" value={form.displayName} maxLength={40} onChange={(e) => set('displayName', e.target.value)} placeholder="Как тебя называть" /></label>
                    <label className="ob-field"><span>Псевдоним — адрес страницы</span>
                      <span className="field-prefix"><span aria-hidden="true">@</span><input className="field" value={form.handle} maxLength={24} onChange={(e) => set('handle', e.target.value.replace(/\s/g, ''))} placeholder="moonrise" aria-describedby="ob-handle-hint" /></span>
                      <small id="ob-handle-hint">{location.host}/u/{form.handle || 'псевдоним'}</small>
                    </label>
                  </div>
                  <div className="ob-media">
                    <div className="ob-sub"><b>Аватарка</b><AvatarField avatar={form.avatar} name={form.displayName || form.handle} onChange={(u) => set('avatar', u)} /></div>
                    <div className="ob-sub"><b>Обложка профиля</b><BannerField banner={form.banner} onChange={(u) => set('banner', u)} /></div>
                  </div>
                  <label className="ob-field"><span>Пара слов о себе <em>необязательно</em></span><textarea className="field" rows={2} maxLength={300} value={form.bio} onChange={(e) => set('bio', e.target.value)} placeholder="Люблю сёнэн и уютные повседневности" /></label>
                  <Toggle on={form.enabled} onChange={(v) => set('enabled', v)} label="Открытый профиль" sub="Тебя можно найти, подписаться и написать. Выключи — и страница будет видна только тебе." />
                </>
              ) : null}

              {step === 1 ? <StyleStep /> : null}
              {step === 2 ? <LinksStep shiki={shiki} imported={imported} onImported={() => setImported(true)} telegram={!!user?.telegram.linked} onRefresh={refresh} /> : null}
              {step === 3 ? <TasteStep posters={posters} marked={marked} setMarked={setMarked} onError={(m) => toast(m)} /> : null}
              {step === 4 ? <DoneStep form={form} hasProfile={hadProfile} shiki={!!shiki?.link || imported} telegram={!!user?.telegram.linked} marked={markedCount} finish={finish} /> : null}
              {err ? <div className="notice-err" role="alert"><I.alert size={16} />{err}</div> : null}
            </section>
            {step !== 3 ? <aside className={'ob-side' + (step === 1 || step === 2 ? ' compact-hide' : '')} aria-label="Так тебя увидят"><Preview form={form} hasProfile={hadProfile || !!form.handle} posters={posters} marked={markedCount} shiki={shiki?.link?.nickname ?? null} telegram={!!user?.telegram.linked} /></aside> : null}
          </div>
        </div>

        <footer className="ob-foot">
          {step > 0 ? <button type="button" className="btn ghost" onClick={() => setStep(step - 1)}><I.left size={15} />Назад</button> : <span />}
          <span className="grow ob-hint">{step === 3 ? (markedCount ? `Отмечено ${markedCount} ${plural(markedCount, 'тайтл', 'тайтла', 'тайтлов')}` : 'Отметь хотя бы пару — рекомендации станут точнее') : step === 0 && !form.handle ? 'Без псевдонима профиль не создастся — его можно завести позже' : ''}</span>
          {step < 4 ? <button type="button" className="btn ghost ob-later" onClick={() => setStep(step + 1)}>Пропустить шаг</button> : null}
          <button type="button" className="btn primary ob-next" onClick={next} aria-busy={saving}>{step === 4 ? 'Начать смотреть' : step === 0 && form.handle ? 'Сохранить и дальше' : 'Дальше'}<I.right size={15} /></button>
        </footer>
      </div>
    </div>
  );
}

/** Медленно плывущая стена постеров за окном. */
function Wall({ posters }: { posters: Card[] | null }) {
  const cols = useMemo(() => {
    const list = (posters ?? []).filter((p) => p.poster);
    if (!list.length) return [];
    return Array.from({ length: 6 }, (_, c) => Array.from({ length: 8 }, (_, i) => list[(c * 5 + i * 3) % list.length]));
  }, [posters]);
  return (
    <div className="ob-wall" aria-hidden="true">
      {cols.map((col, c) => <div key={c} className="ob-col" style={{ animationDuration: `${70 + c * 9}s`, animationDirection: c % 2 ? 'reverse' : 'normal' }}>{[...col, ...col].map((p, i) => <img key={i} src={p.poster!} alt="" loading="lazy" />)}</div>)}
    </div>
  );
}

function Preview({ form, hasProfile, posters, marked, shiki, telegram }: { form: Form; hasProfile: boolean; posters: Card[] | null; marked: number; shiki: string | null; telegram: boolean }) {
  const letter = Array.from(form.displayName || form.handle || 'N')[0]?.toUpperCase() || 'N';
  const bg = form.banner ?? posters?.find((p) => p.poster)?.poster ?? null;
  return (
    <div className="ob-card">
      <div className="ob-card-banner">{bg ? <img src={bg} alt="" /> : null}</div>
      <div className="ob-card-ava">{form.avatar ? <img src={form.avatar} alt="" /> : <span>{letter}</span>}</div>
      <div className="ob-card-body">
        <b className="ob-card-name">{form.displayName || 'Твоё имя'}</b>
        <span className="ob-card-handle">@{form.handle || 'псевдоним'}</span>
        {form.bio ? <p className="ob-card-bio">{form.bio}</p> : null}
        <div className="ob-chips">
          <span className={hasProfile && form.enabled ? 'on' : ''}>{hasProfile && form.enabled ? <I.globe size={12} /> : <I.lock size={12} />}{hasProfile && form.enabled ? 'Открытый' : 'Скрытый'}</span>
          {shiki ? <span className="on"><I.check size={12} />Shikimori</span> : null}
          {telegram ? <span className="on"><I.send size={12} />Telegram</span> : null}
          {marked ? <span className="on"><I.checkCircle size={12} />{marked} в просмотренном</span> : null}
        </div>
      </div>
      <span className="ob-card-cap">Так тебя увидят другие</span>
    </div>
  );
}

function StyleStep() {
  const p = usePrefs();
  return (
    <>
      <h1 id="ob-title">Сделай Nya своей</h1>
      <p className="ob-lead">Выбери тему и цвет — сайт поменяется сразу. Шрифт, фон и плотность — в Настройках → Оформление.</p>
      <div className="ob-themes" role="radiogroup" aria-label="Тема">
        {THEMES.map((t) => (
          <button key={t.value} type="button" role="radio" aria-checked={p.theme === t.value} className={'ob-theme' + (p.theme === t.value ? ' on' : '')} onClick={() => setPrefs({ theme: t.value })}>
            <span className="ob-theme-pic" style={{ background: t.bg }}><i style={{ background: ACCENTS[p.accent].main }} /><i style={{ background: t.fg, opacity: .5 }} /><i style={{ background: t.fg, opacity: .25 }} /></span>
            <b>{t.title}</b><span>{t.sub}</span>
          </button>
        ))}
      </div>
      <h2 className="ob-h2">Акцентный цвет</h2>
      <div className="ob-accents" role="radiogroup" aria-label="Цвет">
        {(Object.keys(ACCENTS) as Accent[]).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={p.accent === k} className={'ob-accent' + (p.accent === k ? ' on' : '')} onClick={() => setPrefs({ accent: k })}>
            <span style={{ background: ACCENTS[k].main }}>{p.accent === k ? <I.check size={16} /> : null}</span>{ACCENTS[k].label}
          </button>
        ))}
      </div>
    </>
  );
}

function LinksStep({ shiki, imported, onImported, telegram, onRefresh }: { shiki: Shiki | null; imported: boolean; onImported: () => void; telegram: boolean; onRefresh: () => Promise<void> }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [bulk, setBulk] = useState<RemoteItem[] | null>(null);
  const [yummy, setYummy] = useState<YummyLoaded | undefined>();
  const [code, setCode] = useState<{ code: string; bot: string | null } | null>(null);
  const getCode = async () => { try { setCode(await api.post('/api/me/telegram/code')); } catch (e: any) { toast(e.message); } };
  return (
    <>
      <h1 id="ob-title">Подключи то, чем уже пользуешься</h1>
      <p className="ob-lead">Перенеси список, чтобы не отмечать всё заново, и получай новые серии в Telegram. Каждый пункт необязателен.</p>
      <div className="ob-links">
        <article className={'ob-link' + (shiki?.link ? ' ok' : '')}>
          <span className="ob-link-ico shiki">S</span>
          <div className="ob-link-txt"><b>Shikimori</b><span>{shiki?.link ? `Привязан: ${shiki.link.nickname}. Список переносится сам и обновляется.` : 'Привяжи аккаунт — список перенесётся и будет обновляться сам.'}</span></div>
          {shiki?.link ? <span className="ob-ok"><I.check size={16} /></span> : shiki && !shiki.configured ? <span className="faint" style={{ fontSize: 13 }}>Скоро</span> : <a className="btn primary sm" href="/api/shikimori/connect"><I.link size={14} />Привязать</a>}
        </article>
        <article className={'ob-link' + (imported ? ' ok' : '')}>
          <span className="ob-link-ico list"><I.upload size={18} /></span>
          <div className="ob-link-txt"><b>Перенести по нику</b><span>Yummy Anime, Shikimori, MyAnimeList или AniList — только ник, без пароля.</span></div>
          {imported ? <span className="ob-ok"><I.check size={16} /></span> : <button type="button" className="btn ghost sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Свернуть' : 'Перенести'}</button>}
        </article>
        {open && !imported ? <div className="ob-import">{bulk ? <BulkImport items={bulk} yummy={yummy} onBack={() => setBulk(null)} /> : <RemoteImport onLoaded={(items, y) => { setYummy(y); setBulk(items); onImported(); }} />}</div> : null}
        <article className={'ob-link' + (telegram ? ' ok' : '')}>
          <span className="ob-link-ico tg"><I.send size={18} /></span>
          <div className="ob-link-txt"><b>Telegram</b><span>{telegram ? 'Подключён: бот пришлёт новую серию с кнопкой «+1».' : 'Бот пришлёт новую серию того, что смотришь, и кнопку «+1».'}</span></div>
          {telegram ? <span className="ob-ok"><I.check size={16} /></span> : code ? (
            <span className="row" style={{ gap: 6 }}>
              {code.bot ? <a className="btn primary sm" href={`https://t.me/${code.bot}?start=${code.code}`} target="_blank" rel="noreferrer">Открыть бота</a> : <code className="ob-code">{code.code}</code>}
              <button type="button" className="btn ghost sm" onClick={() => void onRefresh()}><I.refresh size={14} />Проверить</button>
            </span>
          ) : <button type="button" className="btn ghost sm" onClick={getCode}>Подключить</button>}
        </article>
      </div>
      {code && !telegram ? <p className="ob-note">Нажми «Старт» в боте, вернись сюда и нажми «Проверить». {code.bot ? null : <>Или отправь боту код <b>{code.code}</b>.</>}</p> : null}
    </>
  );
}

function TasteStep({ posters, marked, setMarked, onError }: { posters: Card[] | null; marked: Record<number, boolean>; setMarked: (f: (m: Record<number, boolean>) => Record<number, boolean>) => void; onError: (m: string) => void }) {
  const toggle = async (a: Card) => {
    const on = !marked[a.id];
    setMarked((m) => ({ ...m, [a.id]: on }));
    try {
      if (on) await api.put('/api/entries/' + a.id, { status: 'completed' });
      else await api.del('/api/entries/' + a.id);
    } catch (e: any) { setMarked((m) => ({ ...m, [a.id]: !on })); onError(e.message); }
  };
  return (
    <>
      <h1 id="ob-title">Что из популярного ты уже видел(а)?</h1>
      <p className="ob-lead">Нажимай на постеры — они попадут в «Просмотрено». По ним подберём рекомендации, посчитаем статистику и первые достижения.</p>
      {!posters ? <div className="ob-grid">{Array.from({ length: 12 }, (_, i) => <Skeleton key={i} h={190} r={14} />)}</div>
        : !posters.length ? <p className="ob-note">Каталог сейчас не ответил — этот шаг можно пропустить.</p>
        : (
          <div className="ob-grid">
            {posters.map((a) => (
              <button key={a.id} type="button" className={'ob-tile' + (marked[a.id] ? ' on' : '')} aria-pressed={!!marked[a.id]} onClick={() => void toggle(a)}>
                <Poster src={a.poster} alt="" className="ob-tile-img" />
                <span className="ob-tile-check" aria-hidden="true"><I.check size={18} /></span>
                <span className="ob-tile-t">{a.title}</span>
              </button>
            ))}
          </div>
        )}
    </>
  );
}

function DoneStep({ form, hasProfile, shiki, telegram, marked, finish }: { form: Form; hasProfile: boolean; shiki: boolean; telegram: boolean; marked: number; finish: (to?: string) => void }) {
  const p = usePrefs();
  const list = [
    { ok: hasProfile, t: 'Профиль создан' },
    { ok: !!form.avatar, t: 'Аватарка' },
    { ok: p.theme !== 'dark' || p.accent !== 'coral', t: 'Своё оформление' },
    { ok: shiki, t: 'Список перенесён' },
    { ok: telegram, t: 'Telegram подключён' },
    { ok: marked > 0, t: 'Отмечено просмотренное' },
  ];
  const done = list.filter((x) => x.ok).length, pct = Math.round((done / list.length) * 100);
  const tips: [typeof I.plus, string, string][] = [
    [I.plus, 'Отмечай серии одним нажатием', 'Кнопка «+1» в трекере и на главной — серия засчитана, история и статистика обновятся.'],
    [I.bell, 'Новые серии не пропадут', 'Тайтлы со статусом «Смотрю» попадают в расписание, а о новых сериях приходит уведомление.'],
    [I.chat, 'Обсуждай без спойлеров', 'Комментарии к каждой серии; спойлеры скрываются, пока ты не дошёл до серии.'],
    [I.users, 'Друзья и советы', 'Подписывайтесь друг на друга — сможете советовать тайтлы и сравнивать вкусы.'],
  ];
  return (
    <>
      <h1 id="ob-title">Всё готово — добро пожаловать в Nya!</h1>
      <div className="ob-progress">
        <span className="ob-ring" style={{ ['--p' as string]: pct }}><b>{pct}%</b></span>
        <div className="col" style={{ gap: 8, minWidth: 0 }}>
          <b>Старт {done === list.length ? 'пройден полностью' : `пройден на ${done} из ${list.length}`}</b>
          <ul className="ob-check">{list.map((x) => <li key={x.t} className={x.ok ? 'ok' : ''}>{x.ok ? <I.check size={13} /> : <span />}{x.t}</li>)}</ul>
          {done < list.length ? <span className="faint" style={{ fontSize: 13 }}>Недостающее можно сделать в любой момент в Настройках.</span> : null}
        </div>
      </div>
      <h2 className="ob-h2">Пара советов новичку</h2>
      <div className="ob-tips">{tips.map(([Ico, t, s]) => <div key={t} className="ob-tip"><span><Ico size={16} /></span><b>{t}</b><p>{s}</p></div>)}</div>
      <h2 className="ob-h2">Не знаешь, что посмотреть?</h2>
      <div className="ob-go">
        <button type="button" onClick={() => finish('/quiz')}><I.target size={18} /><b>Квиз</b><span>Пара вопросов — и подборка</span></button>
        <button type="button" onClick={() => finish('/swipe')}><I.layers size={18} /><b>Карточки</b><span>Влево — нет, вправо — в планы</span></button>
        <button type="button" onClick={() => finish('/season')}><I.calendar size={18} /><b>Сезон</b><span>Что выходит сейчас</span></button>
        <button type="button" onClick={() => finish('/community')}><I.users size={18} /><b>Сообщество</b><span>Люди, клубы, тир-листы</span></button>
      </div>
      <p className="ob-note">Нажми <kbd>?</kbd> на любой странице — покажем горячие клавиши. Правила сообщества — <Link className="link" to="/rules" onClick={() => finish()}>здесь</Link>.</p>
    </>
  );
}
