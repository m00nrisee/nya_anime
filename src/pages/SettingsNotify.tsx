import { useEffect, useState } from 'react';
import { I, useToast } from '../components/ui';
import { Checkbox, Select, Toggle } from '../components/ds';
import { NOTICE_KINDS, NOTICE_LABEL, type NoticeKind, type NotifyPrefs } from '../../shared/notices';
import { loadNotifyPrefs, saveNotifyPrefs } from '../lib/noticePopups';
import { SetCard } from './SettingsCard';
import { t } from '../lib/i18n';

const HOUR_OPTS = Array.from({ length: 24 }, (_, h) => ({ value: h, label: String(h).padStart(2, '0') + ':00' }));
const GROUPS: { title: string; kinds: NoticeKind[] }[] = [
  { title: t('Общение'), kinds: ['reply', 'post_comment', 'like', 'post_like', 'news'] },
  { title: t('Друзья'), kinds: ['follow', 'friend'] },
  { title: t('Списки и прогресс'), kinds: ['episode', 'achievement', 'stale'] },
];

/** Какие уведомления получать на сайте, всплывающие окна, браузер и тихие часы. */
export function NotifySettings() {
  const toast = useToast();
  const [p, setP] = useState<NotifyPrefs | null>(null);
  const [perm, setPerm] = useState<NotificationPermission | 'none'>(() => ('Notification' in window ? Notification.permission : 'none'));
  useEffect(() => { void loadNotifyPrefs(true).then(setP); }, []);
  const save = async (patch: Partial<NotifyPrefs>) => {
    if (!p) return;
    const prev = p;
    setP({ ...p, ...patch, types: { ...p.types, ...(patch.types ?? {}) }, quiet: { ...p.quiet, ...(patch.quiet ?? {}) } });
    try { setP(await saveNotifyPrefs(patch)); } catch (e: any) { setP(prev); toast(e.message); }
  };
  const askBrowser = async () => {
    if (!('Notification' in window)) return toast('Этот браузер не умеет показывать уведомления');
    const r = await Notification.requestPermission();
    setPerm(r);
    if (r === 'granted') await save({ browser: true });
    else toast('Браузер не разрешил уведомления — это можно поменять в настройках сайта в браузере');
  };
  if (!p) return <SetCard title="Уведомления на сайте" icon={<I.bell size={18} />}><span className="faint">Загружаем…</span></SetCard>;
  const all = NOTICE_KINDS.every((k) => p.types[k]);
  return (
    <SetCard title="Уведомления на сайте" sub="Колокольчик в шапке: что туда попадает и как об этом сообщать" icon={<I.bell size={18} />}>
      <div className="ntf-groups">
        {GROUPS.map((g) => (
          <div key={g.title} className="ntf-group">
            <span className="ntf-group-t">{t(g.title)}</span>
            {g.kinds.map((k) => <Checkbox key={k} checked={p.types[k]} label={NOTICE_LABEL[k]} onChange={(v) => save({ types: { [k]: v } as NotifyPrefs['types'] })} />)}
          </div>
        ))}
      </div>
      <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => save({ types: Object.fromEntries(NOTICE_KINDS.map((k) => [k, !all])) as NotifyPrefs['types'] })}>{all ? t('Выключить все') : t('Включить все')}</button>
      <div className="col" style={{ gap: 10 }}>
        <Toggle on={p.popup} label="Всплывающие окна" sub="Короткая плашка внизу экрана, когда приходит новое уведомление" onChange={(v) => save({ popup: v })} />
        <Toggle
          on={p.browser && perm === 'granted'}
          label="Уведомления браузера"
          sub={perm === 'denied' ? t('Запрещены в браузере — разреши их в настройках сайта') : perm === 'none' ? t('Браузер их не поддерживает') : t('Когда вкладка с сайтом свёрнута или в фоне')}
          disabled={perm === 'denied' || perm === 'none'}
          onChange={(v) => (v && perm !== 'granted' ? askBrowser() : save({ browser: v }))}
        />
        <Toggle on={p.quiet.on} label="Тихие часы" sub="Без всплывающих окон и сообщений в Telegram — уведомления просто ждут в колокольчике" onChange={(v) => save({ quiet: { ...p.quiet, on: v } })} />
        {p.quiet.on ? (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', paddingLeft: 4 }}>
            <span className="muted">с</span>
            <Select<number> label="Начало тихих часов" size="sm" value={p.quiet.from} onChange={(v) => save({ quiet: { ...p.quiet, from: v } })} options={HOUR_OPTS} />
            <span className="muted">{t('до')}</span>
            <Select<number> label="Конец тихих часов" size="sm" value={p.quiet.to} onChange={(v) => save({ quiet: { ...p.quiet, to: v } })} options={HOUR_OPTS} />
            <span className="faint" style={{ fontSize: 13 }}>{t('по твоему часовому поясу')}</span>
          </div>
        ) : null}
      </div>
    </SetCard>
  );
}
