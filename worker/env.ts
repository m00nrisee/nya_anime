export interface Env {
  DB: D1Database;
  AI: Ai;
  ASSETS: Fetcher;
  SITE_URL: string;
  AI_DAILY_LIMIT: string;
  /** Только для локальной разработки */
  YANI_BASE?: string;
  /** Публичный токен приложения Yummy для заголовка X-Application (wrangler secret put YANI_APP_TOKEN). */
  YANI_APP_TOKEN?: string;
  /** Только для локальной проверки бота: поддельный сервер Telegram */
  TG_BASE?: string;
  /** Секреты: задаются через `wrangler secret put` */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  ANTHROPIC_API_KEY?: string;
  /** Поиск GIF (ключ GIPHY с developers.giphy.com) — необязательный */
  GIPHY_API_KEY?: string;
  OWNER_BOOTSTRAP_SECRET?: string;
  /** Explicit local-only opt-in; never configure in production. */
  LOCAL_BOOTSTRAP?: string;
  /** Только локальный опциональный тест публичных метаданных AniSkip. */
  ANISKIP_PREVIEW?: string;
  /** Local admin-only catalog smoke; never configure preview on production. */
  KODIK_CATALOG_PREVIEW?: string;
  KODIK_PREVIEW_COUNTRY?: string;
  KODIK_API_TOKEN?: string;
  /** Explicit loopback-only Node metadata transport for local workerd connectivity debugging. */
  KODIK_LOCAL_BRIDGE?: string;
  /** Independent local playback gate, explicit rights-approved external IDs and provider HTTPS origins. */
  KODIK_EMBED_PREVIEW?: string;
  /** Separate opt-in for local account writes. */
  KODIK_PROGRESS_PREVIEW?: string;
  KODIK_AUTHORIZED_SHIKIMORI_IDS?: string;
  KODIK_PREVIEW_ORIGINS?: string;
  KODIK_PUBLIC_ENABLED?: string;
  KODIK_PUBLIC_SHIKIMORI_IDS?: string;
  KODIK_PUBLIC_COUNTRIES?: string;
  KODIK_PUBLIC_ORIGINS?: string;
  ANISKIP_PUBLIC?: string;
  /** Edge-local abuse controls; D1 account/IP quotas remain authoritative. */
  KODIK_EDGE_READ?: {limit(options:{key:string}):Promise<{success:boolean}>};
  KODIK_EDGE_WRITE?: {limit(options:{key:string}):Promise<{success:boolean}>};
  KODIK_EDGE_TOTAL?: {limit(options:{key:string}):Promise<{success:boolean}>};
  /** Лимит запросов к API с одного устройства (чтение / изменения), см. worker/lib/edgeLimit.ts. */
  API_RATE?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  API_WRITE_RATE?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  /** Cloudflare Turnstile — проверка на бота: публичный ключ (vars) и секрет (wrangler secret put TURNSTILE_SECRET). */
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  /** Необязательно: Client ID приложения MyAnimeList для импорта списка по нику (секрет) */
  MAL_CLIENT_ID?: string;
  /** Приложение Shikimori (OAuth) для привязки аккаунта: секреты */
  SHIKIMORI_CLIENT_ID?: string;
  SHIKIMORI_CLIENT_SECRET?: string;
  /** Ключ Resend для писем (подтверждение почты, сброс пароля): секрет */
  RESEND_API_KEY?: string;
  /** Необязательно: адрес отправителя, по умолчанию no-reply@nyani.uk */
  MAIL_FROM?: string;
  /** Бесплатный ключ Google AI Studio: ИИ для топов и гайдов вместо Workers AI */
  GEMINI_API_KEY?: string;
  /** Необязательно: другая модель Gemini */
  GEMINI_MODEL?: string;
}
