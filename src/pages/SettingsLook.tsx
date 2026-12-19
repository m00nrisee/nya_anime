import { useState } from 'react';
import { Link } from 'react-router-dom';
import { I, useLoad, useToast } from '../components/ui';
import { Toggle, useConfirm } from '../components/ds';
import { api } from '../lib/api';
import { ago } from '../lib/format';
import { setPrefs, usePrefs } from '../lib/prefs';
import { useAuth } from '../lib/auth';
import { snowSeason } from '../components/Holiday';
import { ACCENTS, designOf, type Accent, type Backdrop, type DesignData, type FontScale, type Theme } from '../../shared/uiPrefs';
import type { Author } from '../../shared/community';
import { SetCard } from './SettingsCard';
import { t } from '../lib/i18n';

const THEMES: { v: Theme; label: string; bg: string; fg: string }[] = [
  { v: 'dark', label: 'Тёмная', bg: '#17141f', fg: '#f4f1fa' },
  { v: 'oled', label: 'Чёрная (OLED)', bg: '#000', fg: '#f4f1fa' },
  { v: 'light', label: 'Светлая', bg: '#f6f3fb', fg: '#1b1426' },
  { v: 'system', label: 'Как в системе', bg: 'linear-gradient(135deg, #f6f3fb 50%, #17141f 50%)', fg: '#7a7088' },
];
const BACKDROPS: { v: Backdrop; label: string; bg: string }[] = [
  { v: 'poster', label: 'Свет от постера', bg: 'radial-gradient(70% 90% at 75% 0%, #ff8a5a99, transparent 70%), #1d1927' },
  { v: 'aurora', label: 'Сияние', bg: 'radial-gradient(60% 80% at 90% 0%, #ff5a6e80, transparent 70%), radial-gradient(60% 80% at 0% 20%, #9c73ff66, transparent 70%), #1d1927' },
  { v: 'sakura', label: 'Сакура', bg: 'radial-gradient(60% 80% at 80% 0%, #ec4f9a66, transparent 70%), #1d1927' },
  { v: 'night', label: 'Звёзды', bg: 'radial-gradient(1px 1px at 20% 30%, #fff, transparent), radial-gradient(1px 1px at 70% 20%, #fff, transparent), radial-gradient(1px 1px at 50% 70%, #fffa, transparent), radial-gradient(80% 60% at 50% -10%, #2e51a2aa, transparent 70%), #10101a' },
  { v: 'plain', label: 'Без фона', bg: '#1d1927' },
];
const FONTS: { v: FontScale; label: string }[] = [{ v: 'sm', label: 'Мельче' }, { v: 'md', label: 'Обычный' }, { v: 'lg', label: 'Крупнее' }];
const THEME_LABEL: Record<Theme, string> = { dark: 'тёмная', oled: 'OLED', light: 'светлая', system: 'системная' };

/** Тема, цвет, фон, размер текста, плотность, анимации и праздничный декор. */
export function AppearanceSettings() {
  const p = usePrefs();
  return (
    <SetCard title="Оформление" sub="Сохраняется в аккаунте и действует на всех устройствах" icon={<I.sparkle size={18} />}>
      <span className="sec-sub">{t('Тема')}</span>
      <div className="ap-grid" role="radiogroup" aria-label="Тема">
        {THEMES.map((tm) => (
          <button key={tm.v} role="radio" aria-checked={p.theme === tm.v} className="ap-opt" onClick={() => setPrefs({ theme: tm.v })}>
            <span className="ap-prev" style={{ background: tm.bg, color: tm.fg }} />
            <b>{t(tm.label)}</b>
          </button>
        ))}
      </div>
      <span className="sec-sub">{t('Цвет акцента')}</span>
      <div className="ap-swatches" role="radiogroup" aria-label="Цвет акцента">
        {(Object.keys(ACCENTS) as Accent[]).map((k) => (
          <button key={k} role="radio" aria-checked={p.accent === k} aria-label={ACCENTS[k].label} data-tip={ACCENTS[k].label} className="ap-swatch" style={{ background: ACCENTS[k].main }} onClick={() => setPrefs({ accent: k })}>
            {p.accent === k ? <I.check size={16} /> : null}
          </button>
        ))}
      </div>
      <span className="sec-sub">{t('Фон')}</span>
      <div className="ap-grid" role="radiogroup" aria-label="Фон">
        {BACKDROPS.map((b) => (
          <button key={b.v} role="radio" aria-checked={p.backdrop === b.v} className="ap-opt" onClick={() => setPrefs({ backdrop: b.v })}>
            <span className="ap-prev" style={{ background: b.bg, color: '#f4f1fa' }} />
            <b>{t(b.label)}</b>
          </button>
        ))}
      </div>
      <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600 }}>{t('Размер текста')}</span>
        <div className="seg" role="radiogroup" aria-label="Размер текста">
          {FONTS.map((f) => <button key={f.v} role="radio" aria-checked={p.font === f.v} onClick={() => setPrefs({ font: f.v })}>{t(f.label)}</button>)}
        </div>
      </div>
      <div className="col" style={{ gap: 10 }}>
        <Toggle on={p.compact} label="Компактный вид" sub="Меньше отступов — больше всего помещается на экране" onChange={(v) => setPrefs({ compact: v })} />
        <Toggle on={p.reduceMotion} label="Без анимаций" sub="Отключает переходы, подсветку и падающий снег" onChange={(v) => setPrefs({ reduceMotion: v })} />
        <Toggle on={p.holiday} label="Праздничное оформление" sub={snowSeason() ? 'Сейчас идёт снег — до 14 января' : 'Снег с 1 декабря по 14 января'} onChange={(v) => setPrefs({ holiday: v })} />
      </div>
      <DesignGallery />
    </SetCard>
  );
}

type DesignItem = { id: number; name: string; data: DesignData; installs: number; createdAt: number; mine: boolean; author: Author | null };

function Dots({ d }: { d: DesignData }) {
  const bg = d.theme === 'light' ? '#f6f3fb' : d.theme === 'oled' ? '#000' : '#17141f';
  return <span className="ds-dots" aria-hidden="true"><span style={{ background: bg }} /><span style={{ background: d.accentHex || ACCENTS[d.accent].main }} /><span style={{ background: d.accentHex ? `color-mix(in srgb, ${d.accentHex} 30%, #fff)` : ACCENTS[d.accent].pale }} /></span>;
}

/** Оформления других людей: можно поставить себе одним нажатием или поделиться своим. */
function DesignGallery() {
  const { user } = useAuth();
  const p = usePrefs();
  const toast = useToast();
  const confirm = useConfirm();
  const [sort, setSort] = useState<'popular' | 'new'>('popular');
  const list = useLoad(() => api.get<{ items: DesignItem[] }>('/api/designs?sort=' + sort), [sort]);
  const [name, setName] = useState('');
  const publish = async () => {
    try { await api.post('/api/designs', { name, data: designOf(p) }); setName(''); toast({ text: 'Оформление опубликовано', kind: 'success' }); list.reload(); } catch (e: any) { toast(e.message); }
  };
  const install = async (d: DesignItem) => {
    const before = designOf(p);
    try {
      const r = await api.post<{ data: DesignData }>(`/api/designs/${d.id}/install`);
      setPrefs(r.data);
      toast({ text: `Оформление «${d.name}» установлено`, kind: 'success', action: { label: 'Вернуть как было', run: () => setPrefs(before) } });
    } catch (e: any) { toast(e.message); }
  };
  const remove = async (d: DesignItem) => {
    if (!(await confirm({ title: `Убрать «${d.name}» из галереи?`, text: 'У тех, кто уже поставил это оформление, оно останется.', ok: 'Убрать', danger: true }))) return;
    try { await api.del('/api/designs/' + d.id); list.reload(); } catch (e: any) { toast(e.message); }
  };
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
        <span className="sec-sub">{t('Оформления сообщества')}</span>
        <div className="seg" role="tablist" aria-label="Сортировка оформлений">
          <button role="tab" aria-selected={sort === 'popular'} onClick={() => setSort('popular')}>{t('Популярные')}</button>
          <button role="tab" aria-selected={sort === 'new'} onClick={() => setSort('new')}>{t('Новые')}</button>
        </div>
      </div>
      {list.data?.items.length ? (
        <div className="col" style={{ gap: 6 }}>
          {list.data.items.map((d) => (
            <div key={d.id} className="ds-card">
              <Dots d={d.data} />
              <div className="grow col" style={{ gap: 2 }}>
                <b>{d.name}</b>
                <span className="faint" style={{ fontSize: 13 }}>
                  {d.author ? <Link className="link" to={'/u/' + d.author.handle}>{d.author.displayName}</Link> : 'Автор скрыт'} · {THEME_LABEL[d.data.theme]}, {ACCENTS[d.data.accent].label.toLowerCase()} · {d.installs ? `поставили ${d.installs}` : ago(d.createdAt)}
                </span>
              </div>
              <button className="btn ghost sm" onClick={() => install(d)}>{t('Поставить')}</button>
              {d.mine || user?.role === 'admin' ? <button className="btn icon ghost sm" aria-label={`Убрать оформление ${d.name}`} data-tip="Убрать из галереи" onClick={() => remove(d)}><I.trash size={15} /></button> : null}
            </div>
          ))}
        </div>
      ) : <span className="faint" style={{ fontSize: 14 }}>{list.data ? 'Пока никто не поделился оформлением — будь первым.' : 'Загружаем…'}</span>}
      <div className="row" style={{ gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <label className="lbl grow" style={{ minWidth: 200 }}>Поделиться текущим оформлением<input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Название, например «Ночная мята»" /></label>
        <button className="btn ghost" disabled={!name.trim()} onClick={publish}><I.upload size={15} />Опубликовать</button>
      </div>
    </>
  );
}

/** Фильтры контента: мат, OVA и спешлы, обсуждения, рейтинги. */
export function FilterSettings() {
  const p = usePrefs();
  return (
    <SetCard title="Фильтры" sub="Что скрывать на сайте" icon={<I.eyeOff size={18} />}>
      <div className="col" style={{ gap: 10 }}>
        <Toggle on={p.profanity} label="Скрывать нецензурные слова" sub="В комментариях, сообщениях и новостях — звёздочками" onChange={(v) => setPrefs({ profanity: v })} />
        <Toggle on={p.hideExtras} label="Без OVA, ONA и спешлов" sub="Только сериалы и фильмы в каталоге, подборках и похожих" onChange={(v) => setPrefs({ hideExtras: v })} />
        <Toggle on={p.hideComments} label="Скрывать обсуждения" sub="Блок комментариев на страницах тайтлов не показывается" onChange={(v) => setPrefs({ hideComments: v })} />
        <Toggle on={p.hideRatings} label="Скрывать рейтинги" sub="Оценки MAL, Shikimori и Yummy — чтобы составлять мнение самому" onChange={(v) => setPrefs({ hideRatings: v })} />
      </div>
    </SetCard>
  );
}

type Hidden = { type: 'dismissed' | 'feedback'; kind: string; animeId: number; otherId: number; title: string; poster: string | null; at: number };
const HIDDEN_LABEL: Record<string, string> = { calendar: 'Скрыто из календаря', top: 'Скрыто из подборок', rec: 'Не рекомендовать', similar: 'Не похоже' };

/** «Вернуть скрытое»: всё, что убрано из календаря, подборок и рекомендаций. */
export function HiddenSettings() {
  const toast = useToast();
  const r = useLoad(() => api.get<{ items: Hidden[] }>('/api/me/hidden'), []);
  const [filter, setFilter] = useState<string>('all');
  const restore = async (h: Hidden) => {
    try {
      if (h.type === 'dismissed') await api.del(`/api/dismissed/${h.kind}/${h.animeId}`);
      else await api.del(`/api/rec-feedback/${h.animeId}/${h.otherId}`);
      r.setData((d) => d && { items: d.items.filter((x) => x !== h) });
      toast(`«${h.title}» снова показывается`);
    } catch (e: any) { toast(e.message); }
  };
  const items = r.data?.items.filter((h) => filter === 'all' || h.kind === filter) ?? [];
  const kinds = [...new Set(r.data?.items.map((h) => h.kind) ?? [])];
  return (
    <SetCard title="Скрытое" sub="Тайтлы, которые ты убрал(а) из календаря, подборок и рекомендаций" icon={<I.refresh size={17} />}>
      {kinds.length > 1 ? (
        <div className="seg" role="tablist" aria-label="Что показать" style={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}>
          <button role="tab" aria-selected={filter === 'all'} onClick={() => setFilter('all')}>Всё</button>
          {kinds.map((k) => <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>{HIDDEN_LABEL[k] ?? k}</button>)}
        </div>
      ) : null}
      {items.length ? (
        <div className="col" style={{ gap: 6, maxHeight: 420, overflowY: 'auto' }}>
          {items.map((h) => (
            <div key={`${h.type}-${h.kind}-${h.animeId}-${h.otherId}`} className="hidden-row">
              {h.poster ? <img src={h.poster} alt="" loading="lazy" /> : <span className="ph" />}
              <div className="grow"><b>{h.title}</b><span>{HIDDEN_LABEL[h.kind] ?? h.kind} · {ago(h.at)}</span></div>
              <button className="btn ghost sm" onClick={() => restore(h)}>{t('Вернуть')}</button>
            </div>
          ))}
        </div>
      ) : <span className="faint" style={{ fontSize: 14 }}>{r.data ? 'Ничего не скрыто.' : 'Загружаем…'}</span>}
    </SetCard>
  );
}

/** Язык интерфейса. */
export function LanguageSettings() {
  const p = usePrefs();
  return (
    <SetCard title="Язык интерфейса" sub="Меню, заголовки и настройки. Названия тайтлов, описания и сообщения людей остаются на языке оригинала." icon={<I.globe size={18} />}>
      <div className="seg" role="radiogroup" aria-label="Language" style={{ alignSelf: 'flex-start' }}>
        <button role="radio" aria-checked={p.lang === 'ru'} onClick={() => setPrefs({ lang: 'ru' })}>Русский</button>
        <button role="radio" aria-checked={p.lang === 'en'} onClick={() => setPrefs({ lang: 'en' })}>English</button>
      </div>
    </SetCard>
  );
}
