import { useEffect, useMemo, useState } from 'react';
import type { SocialSettings } from '../../shared/social';
import { CARD_ACCENTS, CARD_MAX, CARD_STATS, readCard, type CardPrefs, type CardStat, type ProfileCard } from '../../shared/profileCard';
import type { AchievementId } from '../../shared/achievements';
import { Badge } from '../components/Achievements';
import { ProfileCardView, forgetCard } from '../components/MiniProfile';
import { I, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';

/** Настройки мини-профиля: что видно в карточке при наведении. Предпросмотр меняется сразу. */
export function MiniCardSettings({ profile, head }: { profile: SocialSettings | null; head: React.ReactNode }) {
  const ready = !!profile?.enabled && !profile.moderated;
  const r = useLoad(() => (ready ? Promise.all([api.get<ProfileCard>('/api/social/card/' + profile!.handle), api.get<{ card: CardPrefs }>('/api/social/me/card')]) : Promise.resolve(null)), [ready, profile?.handle, profile?.banner, profile?.avatar, profile?.bio, profile?.displayName]);
  const [prefs, setPrefs] = useState<CardPrefs | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const saved = r.data?.[1].card ?? null;
  useEffect(() => { if (saved) setPrefs(saved); }, [saved]);
  const dirty = !!prefs && !!saved && JSON.stringify(prefs) !== JSON.stringify(saved);
  const base = r.data?.[0];
  const opt = base?.options;
  const preview = useMemo<ProfileCard | null>(() => {
    if (!base || !opt || !prefs) return null;
    const badges = prefs.badges.length ? prefs.badges.map((id) => opt.badges.find((b) => b.id === id)).filter((b): b is NonNullable<typeof b> => !!b) : opt.badges.slice(0, 3);
    return {
      ...base,
      viewer: { own: false, mutual: false, following: false, incoming: false },
      accent: prefs.accent,
      bio: prefs.bio ? opt.bio : null,
      stats: opt.showStats ? prefs.stats.map((id) => ({ id, label: CARD_STATS.find((s) => s.id === id)!.label, value: opt.values[id] })) : [],
      badges: opt.showStats ? badges : [],
      watching: prefs.watching ? opt.watching : null,
      options: undefined,
    };
  }, [base, opt, prefs]);
  const toggle = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : list.length >= CARD_MAX ? list : [...list, v]);
  const save = async () => {
    if (!prefs) return;
    setBusy(true);
    try {
      const d = await api.put<{ card: CardPrefs }>('/api/social/me/card', prefs);
      r.setData((x) => (x ? [x[0], { card: readCard(d.card) }] : x));
      if (profile) forgetCard(profile.handle);
      toast({ text: 'Мини-профиль сохранён', kind: 'success' });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  return (
    <section id="p-card" className="anchor set-card">
      {head}
      {!ready ? <p className="muted" style={{ margin: 0 }}>Мини-профиль появляется, когда профиль открыт. Включи его выше и сохрани.</p>
        : !prefs || !preview || !opt ? <Skeleton h={260} r={14} />
        : (
          <div className="mp-set">
            <div className="col" style={{ gap: 16, minWidth: 0 }}>
              <div className="col" style={{ gap: 8 }}>
                <span className="set-label">Числа — до трёх{!opt.showStats ? ' (включи «Показывать статистику» в приватности)' : ''}</span>
                <div className="mp-opts">
                  {CARD_STATS.map((s) => {
                    const on = prefs.stats.includes(s.id);
                    return <button key={s.id} type="button" className="mp-opt" aria-pressed={on} disabled={!opt.showStats || (!on && prefs.stats.length >= CARD_MAX)} onClick={() => setPrefs({ ...prefs, stats: toggle<CardStat>(prefs.stats, s.id) })}>{on ? <span className="n">{prefs.stats.indexOf(s.id) + 1}</span> : null}{s.label}</button>;
                  })}
                </div>
              </div>
              <div className="col" style={{ gap: 8 }}>
                <span className="set-label">Значки — до трёх{prefs.badges.length ? '' : ': сейчас показываются три лучших'}</span>
                {opt.badges.length ? (
                  <div className="mp-opts">
                    {opt.badges.map((b) => {
                      const on = prefs.badges.includes(b.id);
                      return <button key={b.id} type="button" className="mp-opt mp-badge-opt" aria-pressed={on} disabled={!opt.showStats || (!on && prefs.badges.length >= CARD_MAX)} onClick={() => setPrefs({ ...prefs, badges: toggle<AchievementId>(prefs.badges, b.id) })}><Badge a={b} size={24} />{b.title}</button>;
                    })}
                  </div>
                ) : <span className="faint" style={{ fontSize: 13 }}>Открой первые достижения — и их можно будет показать здесь.</span>}
              </div>
              <div className="col" style={{ gap: 8 }}>
                <span className="set-label">Ещё в карточке</span>
                <div className="mp-opts">
                  <button type="button" className="mp-opt" aria-pressed={prefs.bio} onClick={() => setPrefs({ ...prefs, bio: !prefs.bio })}>{prefs.bio ? <I.check size={13} /> : null}«О себе»</button>
                  <button type="button" className="mp-opt" aria-pressed={prefs.watching} onClick={() => setPrefs({ ...prefs, watching: !prefs.watching })}>{prefs.watching ? <I.check size={13} /> : null}Что смотрю сейчас</button>
                </div>
              </div>
              <div className="col" style={{ gap: 8 }}>
                <span className="set-label">Цвет карточки</span>
                <div className="mp-swatches">
                  <button type="button" className="mp-swatch none" aria-pressed={!prefs.accent} title="Цвет сайта" aria-label="Цвет сайта" onClick={() => setPrefs({ ...prefs, accent: null })} />
                  {CARD_ACCENTS.map((c) => <button key={c} type="button" className="mp-swatch" style={{ background: c }} aria-pressed={prefs.accent === c} aria-label={'Цвет ' + c} onClick={() => setPrefs({ ...prefs, accent: c })} />)}
                </div>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="btn primary sm" disabled={!dirty} aria-busy={busy} onClick={save}>Сохранить</button>
                {dirty ? <button type="button" className="btn ghost sm" disabled={busy} onClick={() => setPrefs(saved)}>Отменить</button> : null}
                <span className="field-hint">Баннер и аватарка — из раздела «Профиль»</span>
              </div>
            </div>
            <div className="col" style={{ gap: 8 }}>
              <span className="set-label">Так увидят другие при наведении</span>
              <ProfileCardView c={preview} link={false} />
            </div>
          </div>
        )}
    </section>
  );
}
