import './ownerBadge.css';

/**
 * Значок создателя Nya — красная печать-ханко с «猫» (выбор владельца).
 * Есть только у одного аккаунта: выдаётся миграцией 0021, через API не получить.
 */
const TITLE = 'Создатель Nya Anime';

export function OwnerBadge({ small }: { small?: boolean }) {
  return <span className={'ob ob-seal' + (small ? ' sm' : '')} title={TITLE} aria-label={TITLE}><span aria-hidden="true">猫</span></span>;
}
