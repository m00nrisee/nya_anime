import { useState } from 'react';
import { I, useLoad, useToast } from '../components/ui';
import { Select, Toggle, useConfirm } from '../components/ds';
import { api } from '../lib/api';
import { ago } from '../lib/format';
import { setPrefs, usePrefs } from '../lib/prefs';
import { NIGHT_LIMITS } from '../../shared/uiPrefs';
import { plural } from '../lib/format';
import { SetCard } from './SettingsCard';

/** Трекер: автопропуск филлеров и ночной лимит. */
export function TrackerSettings() {
  const p = usePrefs();
  return (
    <SetCard title="Трекер" sub="Как работает «+1 серия»" icon={<I.check size={18} />}>
      <div className="col" style={{ gap: 12 }}>
        <Toggle on={p.skipFillers} label="Пропускать филлеры" sub="Если для тайтла известен список филлеров, «+1» перепрыгнет их — они засчитаются как пропущенные, без минут в статистике" onChange={(v) => setPrefs({ skipFillers: v })} />
        <div className="row" style={{ gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="col grow" style={{ gap: 2, minWidth: 200 }}>
            <b style={{ fontSize: 15 }}>Ночной лимит</b>
            <span className="muted" style={{ fontSize: 13 }}>С 23:00 до 05:00: после указанного числа серий напомним, что пора спать</span>
          </span>
          <Select<number> label="Ночной лимит" value={p.nightLimit} onChange={(v) => setPrefs({ nightLimit: v })}
            options={NIGHT_LIMITS.map((n) => ({ value: n, label: n ? `${n} ${plural(n, 'серия', 'серии', 'серий')}` : 'Выключен' }))} />
        </div>
      </div>
    </SetCard>
  );
}

/** Подписка на календарь: ссылка .ics для Google, Apple, Outlook. */
export function CalendarFeed() {
  const r = useLoad(() => api.get<{ feed: { hint: string; createdAt: number; lastFetchAt: number | null } | null }>('/api/me/calendar-feed'), []);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const feed = r.data?.feed;
  const make = async () => {
    if (feed && !(await confirm({ title: 'Создать новую ссылку?', text: 'Старая ссылка перестанет работать — календарь, подписанный на неё, обновляться не будет.', ok: 'Создать' }))) return;
    setBusy(true);
    try { const x = await api.post<{ url: string }>('/api/me/calendar-feed'); setLink(x.url); r.reload(); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const off = async () => {
    if (!(await confirm({ title: 'Отключить календарь?', text: 'Ссылка перестанет работать.', ok: 'Отключить', danger: true }))) return;
    await api.del('/api/me/calendar-feed').catch(() => {});
    setLink(''); r.reload();
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast({ text: 'Ссылка скопирована', kind: 'success' }); } catch { toast('Скопируй ссылку вручную'); } };
  return (
    <SetCard title="Календарь серий" sub="Выход новых серий из «Смотрю» и «В планах» — в Google, Apple или Outlook календаре" icon={<I.calendar size={18} />}>
      <div className="col" style={{ gap: 10 }}>
        {link ? (
          <>
            <div className="row" style={{ gap: 8 }}>
              <input className="field grow" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Ссылка на календарь" />
              <button className="btn ghost" onClick={copy}><I.copy size={15} />Копировать</button>
            </div>
            <span className="muted" style={{ fontSize: 13 }}>Добавь ссылку в календарь как подписку («Добавить по URL»). Никому её не показывай: по ней видно, что ты смотришь. Полностью ссылка показывается только сейчас.</span>
          </>
        ) : feed ? (
          <span className="muted" style={{ fontSize: 14 }}>Подписка включена · ссылка начинается с <code>{feed.hint}…</code> · {feed.lastFetchAt ? 'календарь обновлялся ' + ago(feed.lastFetchAt) : 'календарь ещё не подключён'}</span>
        ) : (
          <span className="muted" style={{ fontSize: 14 }}>Ссылки пока нет. Серии берутся из расписания на неделю вперёд, календарь обновляет их сам.</span>
        )}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn ghost" aria-busy={busy} onClick={make}><I.link size={15} />{feed ? 'Новая ссылка' : 'Получить ссылку'}</button>
          {feed ? <button className="btn ghost" onClick={off}>Отключить</button> : null}
        </div>
      </div>
    </SetCard>
  );
}
