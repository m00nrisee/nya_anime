import './ownerBadge.css';

/**
 * Значок создателя Nya — есть только у одного аккаунта (выдаётся миграцией, через API не получить).
 * Варианты: crown — золотая корона «Создатель»; seal — красная печать-ханко с 猫;
 * holo — переливающийся «Основатель»; ears — силуэт кошачьей головы у имени.
 */
export type OwnerBadgeStyle = 'crown' | 'seal' | 'holo' | 'ears';
export const OWNER_BADGE_STYLE: OwnerBadgeStyle = 'seal';
const TITLE = 'Создатель Nya Anime';

export function OwnerBadge({ variant = OWNER_BADGE_STYLE, small }: { variant?: OwnerBadgeStyle; small?: boolean }) {
  const cls = 'ob ob-' + variant + (small ? ' sm' : '');
  if (variant === 'crown') return (
    <span className={cls} title={TITLE} aria-label={TITLE}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" fill="currentColor" /></svg>
      {small ? null : 'Создатель'}
    </span>
  );
  if (variant === 'seal') return <span className={cls} title={TITLE} aria-label={TITLE}><span aria-hidden="true">猫</span></span>;
  if (variant === 'holo') return (
    <span className={cls} title={TITLE} aria-label={TITLE}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" fill="currentColor" /></svg>
      {small ? null : 'Основатель'}
    </span>
  );
  return (
    <span className={cls} title={TITLE} aria-label={TITLE}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 2.5l5 5.2a10 9 0 0 1 8 0l5-5.2V13a9 8.5 0 0 1-18 0z" fill="currentColor" /><circle cx="8.6" cy="13.2" r="1.5" fill="#16131c" /><circle cx="15.4" cy="13.2" r="1.5" fill="#16131c" /></svg>
    </span>
  );
}
