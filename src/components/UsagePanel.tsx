// Админка: что занимает место в базе, что пишет больше всего и сколько осталось до лимитов бесплатного тарифа.
import type { UsageReport } from '../../shared/usage';
import { api } from '../lib/api';
import { I, useLoad } from './ui';

const nf = new Intl.NumberFormat('ru-RU');
export function fmtBytes(b: number) {
  if (b < 1024) return `${b} Б`;
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(b < 10 * 1024 ? 1 : 0)} КБ`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(b < 10 * 1024 ** 2 ? 1 : 0)} МБ`;
  return `${(b / 1024 ** 3).toFixed(2)} ГБ`;
}
const pct = (v: number, of: number) => (of > 0 ? Math.min(100, (v / of) * 100) : 0);
const pctText = (v: number, of: number) => { const p = pct(v, of); return p > 0 && p < 1 ? '<1%' : Math.round(p) + '%'; };

function Meter({ label, value, of, text, share }: { label: string; value: number; of: number; text: string; share?: boolean }) {
  const p = pct(value, of);
  return (
    <div className="use-meter">
      <div className="use-meter-row"><span>{label}</span><b>{text}</b></div>
      <div className={'use-bar' + (share ? ' share' : p >= 80 ? ' hot' : p >= 50 ? ' warm' : '')} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p)}><i style={{ width: Math.max(p, value ? 1 : 0) + '%' }} /></div>
    </div>
  );
}

export function UsagePanel() {
  const r = useLoad(() => api.get<UsageReport>('/api/admin/usage'), []);
  const d = r.data;
  const mediaTotal = d ? d.media.reduce((s, m) => s + m.bytes, 0) : 0;
  const writesTotal = d ? d.writes.reduce((s, w) => s + w.rows, 0) : 0;
  return (
    <section className="set-card">
      <div className="set-head">
        <span className="set-ico" aria-hidden="true"><I.layers size={17} /></span>
        <div className="col grow" style={{ gap: 2 }}><h2 className="h3" style={{ fontSize: 17 }}>Ресурсы и лимиты</h2><span className="faint" style={{ fontSize: 13 }}>Бесплатный тариф Cloudflare: что занято и что пишет больше всего</span></div>
        <button className="btn ghost sm" onClick={() => r.reload()} aria-busy={r.loading}>Обновить</button>
      </div>
      {r.error ? <p className="err">{String(r.error)}</p> : !d ? <p className="faint">Считаю…</p> : (
        <div className="col" style={{ gap: 18 }}>
          <div className="use-grid">
            <Meter label="Место в базе" value={d.dbBytes ?? mediaTotal} of={d.free.storageBytes} text={`${fmtBytes(d.dbBytes ?? mediaTotal)} из 5 ГБ · ${pctText(d.dbBytes ?? mediaTotal, d.free.storageBytes)}`} />
            <Meter label="Записи за сутки (оценка)" value={writesTotal} of={d.free.rowsWrittenPerDay} text={`${nf.format(writesTotal)} из 100 000 · ${pctText(writesTotal, d.free.rowsWrittenPerDay)}`} />
          </div>
          <div className="use-users"><span><b>{nf.format(d.users.total)}</b> пользователей</span><span><b>{nf.format(d.users.active24h)}</b> заходили за сутки</span><span><b>{nf.format(d.users.entries)}</b> записей в трекерах</span></div>

          <div className="col" style={{ gap: 8 }}>
            <h3 className="use-h">Что занимает место</h3>
            {d.media.map((m) => <Meter key={m.key} label={`${m.label} · ${nf.format(m.count)}`} value={m.bytes} of={d.dbBytes ?? mediaTotal} text={fmtBytes(m.bytes)} share />)}
            {d.dbBytes ? <Meter label="Остальная база: трекеры, история, сообщество" value={Math.max(0, d.dbBytes - mediaTotal)} of={d.dbBytes} text={fmtBytes(Math.max(0, d.dbBytes - mediaTotal))} share /> : null}
          </div>

          <div className="col" style={{ gap: 8 }}>
            <h3 className="use-h">Что пишет в базу за сутки</h3>
            {d.writes.map((w) => <Meter key={w.key} label={w.label} value={w.rows} of={Math.max(1, writesTotal)} text={nf.format(w.rows)} share />)}
          </div>

          <p className="field-hint">Записи — нижняя оценка: Cloudflare считает ещё обновления индексов и отметку «онлайн» (не чаще раза в минуту на человека). Точные чтения, записи и запросы за день — в панели Cloudflare: Storage &amp; databases → D1 и Workers &amp; Pages → nya-anime. Лимиты бесплатного тарифа на день: 100 000 запросов, 5 млн чтений строк, 100 000 записей строк, 5 ГБ места на весь аккаунт. Счёт на бесплатном тарифе не приходит — при превышении сайт ограничивается до сброса лимита.</p>
        </div>
      )}
    </section>
  );
}
