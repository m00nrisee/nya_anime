import type { ReactNode } from 'react';
import { t } from '../lib/i18n';

/** Карточка раздела на странице настроек. */
export function SetCard({ title, sub, icon, children, danger }: { title: string; sub?: string; icon?: ReactNode; children: ReactNode; danger?: boolean }) {
  return (
    <section className={'set-card' + (danger ? ' danger' : '')}>
      <div className="set-head">
        {icon ? <span className="set-ico" aria-hidden="true">{icon}</span> : null}
        <div className="col grow" style={{ gap: 2 }}>
          <h2 className="h3" style={{ fontSize: 17 }}>{t(title)}</h2>
          {sub ? <span className="faint" style={{ fontSize: 13 }}>{t(sub)}</span> : null}
        </div>
      </div>
      {children}
    </section>
  );
}
