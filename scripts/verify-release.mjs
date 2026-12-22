// Проверяем production-артефакты после полной сборки. Не обращаемся к Cloudflare.
import { readdirSync, readFileSync } from 'node:fs';
const assets = new URL('../dist/assets/', import.meta.url);
const js = readdirSync(assets).filter(name => name.endsWith('.js'));
if (!js.length) throw new Error('Нет JS-ассетов в dist/assets: сначала выполните npm run build');
for (const name of js) {
  const source = readFileSync(new URL(name, assets), 'utf8');
  if (source.includes('/watch-preview/') || source.includes('/api/playback/preview-')) {
    throw new Error('Локальный предпросмотр плеера попал в production: ' + name);
  }
}
console.log('Production assets: local-only playback routes excluded (' + js.length + ' JS files).');

// Native player fullscreen stays enabled on desktop. TV mode uses the parent stage
// so that remote keys remain outside the cross-origin iframe.
const player = readFileSync(new URL('../src/components/KodikPreview.tsx', import.meta.url), 'utf8');
const frame = player.match(/<iframe\b[^>]*className="kodik-preview-frame"[^>]*\/>/)?.[0];
if (!frame || !frame.includes("allow={tvRemote?'autoplay; picture-in-picture':'autoplay; fullscreen; picture-in-picture'}") ||
    !frame.includes('allowFullScreen={!tvRemote}') || !frame.includes('tabIndex={tvRemote?-1:undefined}')) {
  throw new Error('Kodik iframe must retain native fullscreen on desktop, with parent-only fullscreen and focus on TV');
}
if (player.includes('watch-fullscreen-toggle') || player.includes('requestFullscreen(')) {
  throw new Error('Duplicate fullscreen control in Kodik player');
}
console.log('Native Kodik fullscreen (desktop) and parent remote fullscreen (TV): OK.');
