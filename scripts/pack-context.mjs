// Весь проект одним markdown-файлом — чтобы другой ИИ понял устройство и логику целиком.
// Запуск: npm run context  →  nya-anime-context.md (в .gitignore)
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const OUT = 'nya-anime-context.md';
// Только код и документы проекта: без навыков ассистента, картинок, lock-файла и сгенерированного
const SKIP = [/^\.claude\//, /^skills-lock\.json$/, /package-lock\.json$/, /\.(png|jpe?g|webp|gif|ico|svg|zip|woff2?)$/i];
const LANG = { ts: 'ts', tsx: 'tsx', js: 'js', mjs: 'js', json: 'json', jsonc: 'jsonc', sql: 'sql', css: 'css', html: 'html', md: 'markdown', csv: 'csv' };

const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter((f) => f && !SKIP.some((r) => r.test(f)));
// Сначала обзор, потом документы, потом код
const rank = (f) => (f === 'docs/ARCHITECTURE.md' ? 0 : f.endsWith('.md') ? 1 : f.startsWith('migrations/') || f.startsWith('shared/') ? 2 : f.startsWith('worker/') ? 3 : f.startsWith('src/') ? 4 : 5);
files.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));

let out = `# Nya Anime — весь проект в одном файле\n\nСобрано ${new Date().toISOString().slice(0, 10)}. Файлов: ${files.length}.\n` +
  `Начни с раздела docs/ARCHITECTURE.md — там устройство и логика; дальше исходники целиком.\n\n## Список файлов\n\n` +
  files.map((f) => `- ${f}`).join('\n') + '\n';
// Данные владельца (Топ-100, архивные топы) — только начало: структура видна, объём не раздувается
const DATA = /^(worker\/data|data\/archive)\//;
const preview = (text, n = 30) => {
  const lines = text.split('\n');
  return lines.length <= n ? text : lines.slice(0, n).join('\n') + `\n… (ещё ${lines.length - n} строк данных опущено)`;
};
for (const f of files) {
  let text = readFileSync(f, 'utf8');
  if (DATA.test(f)) text = preview(f.endsWith('.json') ? JSON.stringify(JSON.parse(text), null, 1) : text);
  const lang = LANG[f.split('.').pop()] || '';
  const fence = text.includes('```') ? '~~~~' : '```';
  out += `\n\n---\n\n## ${f}\n\n${fence}${lang}\n${text.replace(/\n$/, '')}\n${fence}\n`;
}
writeFileSync(OUT, out);
console.log(`${OUT}: ${files.length} файлов, ${(out.length / 1024).toFixed(0)} КБ`);
