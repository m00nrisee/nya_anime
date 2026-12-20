// Ошибки в браузере уходят на сервер анонимно: текст, начало стека, страница без параметров.
// Не больше 5 отчётов за загрузку страницы, одинаковые — один раз.
const sent = new Set<string>();
let left = 5;

export function reportError(message: unknown, stack?: unknown) {
  if (import.meta.env.DEV || left <= 0) return;
  const msg = String(message ?? '').slice(0, 300);
  if (!msg || /ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:/.test(msg + String(stack ?? ''))) return;
  const key = msg + String(stack ?? '').slice(0, 200);
  if (sent.has(key)) return;
  sent.add(key);
  left--;
  try {
    void fetch('/api/errors', {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: msg, stack: String(stack ?? '').slice(0, 2000), path: location.pathname }),
    }).catch(() => undefined);
  } catch { /* отчёт не должен ломать страницу */ }
}

export function installErrorReporter() {
  window.addEventListener('error', (e) => reportError(e.message, e.error?.stack));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    // Ошибки запросов к API показываются пользователю и так — их не шлём
    if (r && typeof r === 'object' && 'status' in r) return;
    reportError(r?.message ?? r, r?.stack);
  });
}
