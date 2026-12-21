// Сводка ресурсов для админа: место в базе, картинки, записи за сутки, лимиты бесплатного тарифа Cloudflare.

export interface UsageMedia { key: string; label: string; count: number; bytes: number }
export interface UsageWrites { key: string; label: string; rows: number }
export interface UsageReport {
  /** Размер базы по данным D1 (null — сервер не сообщил, например локально). */
  dbBytes: number | null;
  media: UsageMedia[];
  /** Новые и изменённые строки за последние 24 часа по источникам (нижняя оценка: индексы D1 тоже считает записями). */
  writes: UsageWrites[];
  users: { total: number; active24h: number; entries: number };
  /** Лимиты бесплатного тарифа Workers и D1 на день (из таблицы Cloudflare, декабрь 2026). */
  free: { storageBytes: number; rowsReadPerDay: number; rowsWrittenPerDay: number; requestsPerDay: number };
  at: number;
}

export const FREE_LIMITS: UsageReport['free'] = { storageBytes: 5 * 1024 ** 3, rowsReadPerDay: 5_000_000, rowsWrittenPerDay: 100_000, requestsPerDay: 100_000 };
