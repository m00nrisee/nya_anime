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

// Fullscreen must include site-owned skip controls, not just the cross-origin iframe.
const player = readFileSync(new URL('../src/components/KodikPreview.tsx', import.meta.url), 'utf8');
const stage = readFileSync(new URL('../src/components/TvPlayerRemote.tsx', import.meta.url), 'utf8');
const skip = readFileSync(new URL('../src/components/SkipPrompt.tsx', import.meta.url), 'utf8');
const frame = player.match(/<iframe\b[^>]*className="kodik-preview-frame"[^>]*\/>/)?.[0];
if (!frame || !frame.includes("fullscreen 'none'") || frame.includes('allowFullScreen') ||
    !frame.includes('tabIndex={tvRemote?-1:undefined}') || !frame.includes('sandbox="allow-scripts allow-same-origin allow-presentation"') ||
    !stage.includes('requestFullscreen()') || !player.includes('<SkipPrompt') || !skip.includes('watch-skip-overlay')) {
  throw new Error('Kodik fullscreen must keep the parent controls and iframe sandbox');
}
console.log('Parent player fullscreen and skip controls: OK.');
