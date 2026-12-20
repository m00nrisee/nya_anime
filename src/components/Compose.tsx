// Эмодзи и GIF для полей сообщений: комментарии, общий чат, личные сообщения, комнаты, клубы.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { GIF_RE, gifLabel, splitBody, type GifItem } from '../../shared/gif';
import { findTimecodes } from '../../shared/communityPlus';
import { api } from '../lib/api';
import { cleanText } from '../lib/filters';
import { I } from './ui';
import { FI } from './funIcons';

// ---------- Отображение ----------

const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\s){1,24}$/u;
const isBigEmoji = (s: string) => ONLY_EMOJI.test(s) && !/[0-9#*]/.test(s.replace(/\s/g, '')) && [...s.replace(/\s/g, '')].length <= 12;

/** Текст сообщения с GIF. Сообщение только из эмодзи (немного) показывается крупно. */
export type TcLinks = { max: number; seek: (sec: number) => void };

/** Текст с таймкодами-кнопками: «20:12» в обсуждении серии открывает плеер на этом месте. */
function TextWithTc({ text, tc }: { text: string; tc?: TcLinks }) {
  const found = tc ? findTimecodes(text, tc.max) : [];
  if (!found.length) return <>{cleanText(text)}</>;
  const out: ReactNode[] = [];
  let at = 0;
  found.forEach((m, i) => {
    if (m.start > at) out.push(cleanText(text.slice(at, m.start)));
    out.push(<button key={i} type="button" className="tc-link" title="Открыть плеер на этом моменте" onClick={(e) => { e.stopPropagation(); tc!.seek(m.sec); }}><I.play size={9} />{text.slice(m.start, m.end)}</button>);
    at = m.end;
  });
  if (at < text.length) out.push(cleanText(text.slice(at)));
  return <>{out}</>;
}

export function MsgBody({ text, as: Tag = 'p', className = '', onClick, tc }: { text: string; as?: 'p' | 'div' | 'span'; className?: string; onClick?: () => void; tc?: TcLinks }) {
  const parts = splitBody(text);
  const big = parts.length === 1 && 'text' in parts[0] && isBigEmoji(parts[0].text);
  if (parts.length === 1 && 'text' in parts[0]) return <Tag className={className + (big ? ' msg-big-emoji' : '')} onClick={onClick}><TextWithTc text={parts[0].text} tc={tc} /></Tag>;
  return (
    <Tag className={className + ' msg-rich'} onClick={onClick}>
      {parts.map((p, i) => 'text' in p
        ? <span key={i} className="msg-text"><TextWithTc text={p.text} tc={tc} /></span>
        : <Gif key={i} {...p.gif} />)}
    </Tag>
  );
}

function Gif({ src, w, h }: { src: string; w: number; h: number }) {
  const [off, setOff] = useState(false);
  if (off) return <span className="msg-gif-off">GIF не загрузилась</span>;
  return <img className="msg-gif" src={src} width={w} height={h} alt="GIF" loading="lazy" referrerPolicy="no-referrer" onError={() => setOff(true)} />;
}

/** Короткий текст для списков и уведомлений. */
export const previewText = (s: string) => cleanText(gifLabel(s));

// ---------- Вложение GIF в черновике ----------

/** Черновик → тело сообщения: GIF идёт отдельной строкой в конце. */
export const withGif = (text: string, gif: GifItem | null) => (gif ? (text.trim() ? text.trim() + '\n' + gif.token : gif.token) : text);
/** Тело → черновик для редактирования: GIF уходит во вложение. */
export function takeGif(body: string): { text: string; gif: GifItem | null } {
  const m = [...body.matchAll(GIF_RE)][0];
  if (!m) return { text: body, gif: null };
  const parts = splitBody(m[0]);
  const g = 'gif' in parts[0] ? parts[0].gif : null;
  return { text: body.replace(m[0], '').trim(), gif: g ? { token: m[0], preview: g.src, w: g.w, h: g.h, title: '' } : null };
}

export function GifChip({ gif, onRemove }: { gif: GifItem; onRemove: () => void }) {
  return (
    <span className="gif-chip">
      <img src={gif.preview} alt="Выбранный GIF" referrerPolicy="no-referrer" />
      <button type="button" className="gif-chip-x" aria-label="Убрать GIF" onClick={onRemove}><I.x size={12} /></button>
    </span>
  );
}

// ---------- Всплывающие панели ----------

function Pop({ open, onClose, label, children, wide }: { open: boolean; onClose: () => void; label: string; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const c = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.cx-btn')) onClose(); };
    window.addEventListener('keydown', k, true);
    window.addEventListener('mousedown', c);
    return () => { window.removeEventListener('keydown', k, true); window.removeEventListener('mousedown', c); };
  }, [open, onClose]);
  if (!open) return null;
  return <div ref={box} className={'cx-pop' + (wide ? ' wide' : '')} role="dialog" aria-label={label}>{children}</div>;
}

const EMOJI: [string, string][] = [
  ['Смайлы', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😝 🤗 🤭 🤫 🤔 🫡 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 😴 😷 🥵 🥶 🥴 😵 🤯 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 🥹 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👻 👽 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾'],
  ['Жесты', '👍 👎 👌 🤌 ✌️ 🤞 🫶 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🖐️ 👋 🤚 👏 🙌 👐 🤲 🙏 💪 🫵 🤝 ✍️ 💅 👀 👁️ 🧠 🫠'],
  ['Сердца', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 💢 💥 💫 💦 💨 🔥 ✨ ⭐ 🌟 ⚡ 🌈'],
  ['Аниме', '🌸 🎎 🎏 🎐 🏮 ⛩️ 🗾 🍙 🍘 🍥 🍜 🍣 🍱 🍡 🍵 🥢 🎌 🗡️ ⚔️ 🏯 🌙 🌕 🦊 🐱 🐉 👘 🎮 📺 🎬 🎧 🎤 📚 ✏️ 💤 💭 💬 🔔 🎉 🎊 🏆 🥇 🎯'],
  ['Животные', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦆 🦉 🦇 🐺 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🐙 🦑 🦀 🐠 🐬 🐳 🦈 🐊 🐈 🐾'],
  ['Еда', '🍎 🍓 🍒 🍑 🍍 🥭 🍉 🍌 🍋 🍇 🥝 🍅 🥑 🌽 🍞 🧀 🍳 🍔 🍟 🍕 🌭 🥪 🌮 🍿 🍩 🍪 🎂 🍰 🧁 🍫 🍬 🍭 🍦 ☕ 🧋 🥤 🍺'],
  ['Символы', '✅ ❌ ❓ ❗ ‼️ ⁉️ 💤 🆗 🆒 🆕 🔞 ⚠️ 🚫 ♻️ ➕ ➖ ✖️ ➗ 🔝 🔜 ▶️ ⏸️ ⏭️ 🔁 🔀 🎵 🎶 💲 ©️ ®️ ™️'],
];
const RECENT_KEY = 'nya:emoji-recent';
const readRecent = (): string[] => { try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 24) : []; } catch { return []; } };

function EmojiPanel({ onPick }: { onPick: (e: string) => void }) {
  const [recent, setRecent] = useState(readRecent);
  const [tab, setTab] = useState(recent.length ? -1 : 0);
  const pick = (e: string) => {
    const next = [e, ...recent.filter((x) => x !== e)].slice(0, 24);
    setRecent(next);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* приватный режим */ }
    onPick(e);
  };
  const list = tab === -1 ? recent : EMOJI[tab][1].split(' ');
  return (
    <>
      <div className="cx-tabs" role="tablist" aria-label="Группы эмодзи">
        {recent.length ? <button type="button" role="tab" aria-selected={tab === -1} title="Недавние" onClick={() => setTab(-1)}><FI.recent size={16} /></button> : null}
        {EMOJI.map(([name, s], i) => <button key={name} type="button" role="tab" aria-selected={tab === i} title={name} onClick={() => setTab(i)}>{s.split(' ')[0]}</button>)}
      </div>
      <div className="cx-emoji" role="listbox" aria-label={tab === -1 ? 'Недавние' : EMOJI[tab][0]}>
        {list.map((e) => <button key={e} type="button" role="option" aria-selected={false} onClick={() => pick(e)}>{e}</button>)}
      </div>
    </>
  );
}

/** Две колонки «кирпичиками»: каждую GIF кладём в колонку, которая сейчас ниже. Прокрутка — только вертикальная. */
function columns(items: GifItem[]) {
  const cols: GifItem[][] = [[], []], hs = [0, 0];
  for (const g of items) { const i = hs[0] <= hs[1] ? 0 : 1; cols[i].push(g); hs[i] += g.h / Math.max(1, g.w); }
  return cols;
}

/** Своя иконка эмодзи в стиле сайта: круглая мордочка с ушками и румянцем. */
function EmojiIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5.2 8.2 4.6 3.8l4 2.1M18.8 8.2l.6-4.4-4 2.1" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="12" cy="13" r="8" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.6 12.4v.2M15.4 12.4v.2" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M9.4 15.6c.7.8 1.6 1.2 2.6 1.2s1.9-.4 2.6-1.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="7.4" cy="15.2" r="1.2" fill="var(--accent)" opacity=".75" />
      <circle cx="16.6" cy="15.2" r="1.2" fill="var(--accent)" opacity=".75" />
    </svg>
  );
}

function GifPanel({ onPick }: { onPick: (g: GifItem) => void }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<GifItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [off, setOff] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async (query: string, pos = '') => {
    setBusy(true); setErr('');
    try {
      const r = await api.get<{ enabled: boolean; items: GifItem[]; next: string | null }>('/api/gifs?' + new URLSearchParams({ q: query, ...(pos ? { pos } : {}) }));
      if (!r.enabled) { setOff(true); return; }
      setItems((cur) => (pos && cur ? [...cur, ...r.items] : r.items));
      setNext(r.next);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  useEffect(() => {
    const t = window.setTimeout(() => void load(q.trim()), q ? 350 : 0);
    return () => window.clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  if (off) return <p className="cx-empty">GIF пока не подключены на сервере.</p>;
  return (
    <>
      <label className="cx-search"><I.search size={15} /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти GIF" aria-label="Поиск GIF" maxLength={50} /></label>
      {err ? <p className="cx-empty">{err}</p> : null}
      <div className="cx-gifs" onScroll={(e) => { const el = e.currentTarget; if (next && !busy && el.scrollTop + el.clientHeight > el.scrollHeight - 160) void load(q.trim(), next); }}>
        {columns(items ?? []).map((col, i) => (
          <div key={i} className="cx-gif-col">
            {col.map((g) => (
              <button key={g.token} type="button" className="cx-gif" title={g.title} onClick={() => onPick(g)}>
                <img src={g.preview} alt={g.title || 'GIF'} loading="lazy" referrerPolicy="no-referrer" style={{ aspectRatio: `${g.w} / ${g.h}` }} />
              </button>
            ))}
          </div>
        ))}
        {busy && items?.length ? <span className="cx-gif-busy" aria-live="polite">Загружаю…</span> : null}
      </div>
      {items && !items.length && !busy ? <p className="cx-empty">Ничего не нашлось</p> : null}
      <span className="cx-credit">Powered by GIPHY</span>
    </>
  );
}

/** Кнопки «эмодзи» и «GIF» для поля ввода. Эмодзи вставляется на место курсора. */
export function ComposeExtras({ inputRef, value, onChange, onGif, gif = true }: {
  inputRef: RefObject<HTMLTextAreaElement | HTMLInputElement | null>; value: string; onChange: (v: string) => void; onGif?: (g: GifItem) => void; gif?: boolean;
}) {
  const [open, setOpen] = useState<'emoji' | 'gif' | null>(null);
  const insert = (e: string) => {
    const el = inputRef.current;
    const at = el?.selectionStart ?? value.length, end = el?.selectionEnd ?? at;
    const next = value.slice(0, at) + e + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(at + e.length, at + e.length); } });
  };
  return (
    <span className="cx">
      <button type="button" className={'cx-btn' + (open === 'emoji' ? ' on' : '')} aria-label="Эмодзи" aria-expanded={open === 'emoji'} title="Эмодзи" onClick={() => setOpen(open === 'emoji' ? null : 'emoji')}><EmojiIcon /></button>
      {gif && onGif ? <button type="button" className={'cx-btn gif' + (open === 'gif' ? ' on' : '')} aria-label="GIF" aria-expanded={open === 'gif'} title="GIF" onClick={() => setOpen(open === 'gif' ? null : 'gif')}>GIF</button> : null}
      <Pop open={open === 'emoji'} onClose={() => setOpen(null)} label="Эмодзи"><EmojiPanel onPick={insert} /></Pop>
      <Pop open={open === 'gif'} onClose={() => setOpen(null)} label="GIF" wide><GifPanel onPick={(g) => { onGif?.(g); setOpen(null); }} /></Pop>
    </span>
  );
}
