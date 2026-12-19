// Проверяем production-артефакты после полной сборки. Не обращаемся к Cloudflare.
import { readdirSync, readFileSync } from 'node:fs';
const assets = new URL('../dist/assets/', import.meta.url);
const js = readdirSync(assets).filter(name => name.endsWith('.js'));
if (!js.length) throw new Error('Нет JS-ассетов в dist/assets: сначала выполните npm run build');
for (const name of js) {
  const source = readFileSync(new URL(name, assets), 'utf8');
  if (source.includes('/watch-preview/') || source.includes('/api/playback/preview-source/') || source.includes('/api/playback/preview-catalog/')) {
    throw new Error('Локальный предпросмотр плеера попал в production: ' + name);
  }
}
console.log('Production assets: local-only playback preview excluded (' + js.length + ' JS files).');
