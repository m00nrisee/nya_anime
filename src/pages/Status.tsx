import { PageHead } from '../components/layout';
import { ErrorBox, I, Skeleton, useLoad } from '../components/ui';
import { api } from '../lib/api';
import { ago } from '../lib/format';

type Part = { key: string; label: string; ok: boolean | null; at: number | null };
type StatusData = { ok: boolean; checkedAt: number; parts: Part[]; errors24h: number };

/** Состояние сервиса: сайт, база, каталог и фоновые задачи. Без личных данных. */
export default function Status() {
  const s = useLoad(() => api.get<StatusData>('/api/status'), []);
  const d = s.data;
  return (
    <main className="wrap page status-page">
      <PageHead title="Состояние сайта" />
      <p className="muted" style={{ marginTop: -8 }}>Работают ли сайт, каталог и фоновые задачи — проверка в реальном времени.</p>
      {s.error ? <ErrorBox text={s.error} retry={s.reload} /> : null}
      {!d && !s.error ? <Skeleton h={220} /> : null}
      {d ? (
        <>
          <div className={'st-banner ' + (d.ok ? 'ok' : 'bad')} role="status">
            <span className="st-dot" aria-hidden="true" />
            <div className="col" style={{ gap: 2 }}>
              <b>{d.ok ? 'Всё работает' : 'Есть неполадки'}</b>
              <span className="faint">Проверено {ago(d.checkedAt)} · <button className="link" onClick={s.reload}>обновить</button></span>
            </div>
          </div>
          <ul className="st-list">
            {d.parts.map((p) => (
              <li key={p.key} className="st-row">
                <span className={'st-dot ' + (p.ok === true ? 'ok' : p.ok === false ? 'bad' : 'idle')} aria-hidden="true" />
                <span className="grow">{p.label}</span>
                <span className="faint st-note">{p.ok === null ? 'ещё не запускалось' : p.ok ? (p.at ? (['site', 'db', 'catalog'].includes(p.key) ? 'работает' : `запуск ${ago(p.at)}`) : 'работает') : 'не отвечает'}</span>
              </li>
            ))}
          </ul>
          <p className="faint" style={{ fontSize: 13 }}>
            <I.alert size={13} /> Ошибок в браузерах за сутки: {d.errors24h}. Нашли ошибку? Напиши администрации — ссылка на странице «О проекте».
          </p>
        </>
      ) : null}
    </main>
  );
}
