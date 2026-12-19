import { useMemo, useState } from 'react';
import { offsetLabel, TIMEZONES, tzOffset } from '../../shared/timezone';
import type { User } from '../../shared/types';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { browserZone } from '../lib/zone';
import { Select } from './ds';
import { I, useToast } from './ui';

const cityOf = (tz: string) => TIMEZONES.find((z) => z.tz === tz)?.city ?? tz.split('/').pop()!.replace(/_/g, ' ');

/** Часовой пояс аккаунта: сохраняется сразу, время на сайте пересчитывается. */
export function TimezoneSelect() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const mine = user?.tz ?? browserZone();
  const options = useMemo(() => {
    const zones = [...new Set([...TIMEZONES.map((z) => z.tz), mine, browserZone()])];
    return zones
      .map((tz) => ({ tz, off: tzOffset(tz) }))
      .sort((a, b) => a.off - b.off || cityOf(a.tz).localeCompare(cityOf(b.tz), 'ru'))
      .map(({ tz, off }) => ({ value: tz, label: cityOf(tz), hint: offsetLabel(off) + (tz === browserZone() ? ' · как на этом устройстве' : ''), text: `${cityOf(tz)} ${tz} ${offsetLabel(off)}` }));
  }, [mine]);
  const save = async (tz: string) => {
    if (!user || tz === user.tz) return;
    setBusy(true);
    try {
      const r = await api.put<{ user: User }>('/api/me', { tz });
      setUser(r.user);
      toast({ text: `Часовой пояс: ${cityOf(tz)} (${offsetLabel(tzOffset(tz))})`, kind: 'success' });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const now = new Date(Date.now() + tzOffset(mine) * 1000);
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Select label="Часовой пояс" value={mine} options={options} onChange={save} search disabled={busy || !user} style={{ flex: '1 1 260px' }} block />
        {browserZone() !== mine ? <button type="button" className="btn ghost sm" disabled={busy} onClick={() => save(browserZone())}><I.pin size={14} />Как на устройстве</button> : null}
      </div>
      <span className="field-hint">Сейчас у тебя {String(now.getUTCHours()).padStart(2, '0')}:{String(now.getUTCMinutes()).padStart(2, '0')} · {offsetLabel(tzOffset(mine))}. По этому времени — расписание, история, итоги года и сводки в Telegram.</span>
    </div>
  );
}
