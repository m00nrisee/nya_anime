// Эмодзи и GIF для полей сообщений: комментарии, общий чат, личные сообщения, комнаты, клубы.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { GIF_RE, gifLabel, splitBody, type GifItem } from '../../shared/gif';
import { api } from '../lib/api';
import { cleanText } from '../lib/filters';
import { I } from './ui';

// ---------- Отображение ----------

const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\s){1,24}$/u;
const isBigEmoji = (s: string) => ONLY_EMOJI.test(s) && !/[0-9#*]/.test(s.replace(/\s/g, '')) && [...s.replace(/\s/g, '')].length <= 12;

/** Текст сообщения с GIF. Сообщение только из эмодзи (немного) показывается крупно. */
export function MsgBody({ text, as: Tag = 'p', className = '', onClick }: { text: string; as?: 'p' | 'div' | 'span'; className?: string; onClick?: () => void }) {
  const parts = splitBody(text);
  const big = parts.length === 1 && 'text' in parts[0] && isBigEmoji(parts[0].text);
  if (parts.length === 1 && 'text' in parts[0]) return <Tag className={className + (big ? ' msg-big-emoji' : '')} onClick={onClick}>{cleanText(parts[0].text)}</Tag>;
  return (
    <Tag className={className + ' msg-rich'} onClick={onClick}>
      {parts.map((p, i) => 'text' in p
        ? <span key={i} className="msg-text">{cleanText(p.text)}</span>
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
        {recent.length ? <button type="button" role="tab" aria-selected={tab === -1} title="Недавние" onClick={() => setTab(-1)}>🕘</button> : null}
        {EMOJI.map(([name, s], i) => <button key={name} type="button" role="tab" aria-selected={tab === i} title={name} onClick={() => setTab(i)}>{s.split(' ')[0]}</button>)}
      </div>
      <div className="cx-emoji" role="listbox" aria-label={tab === -1 ? 'Недавние' : EMOJI[tab][0]}>
        {list.map((e) => <button key={e} type="button" role="option" aria-selected={false} onClick={() => pick(e)}>{e}</button>)}
      </div>
    </>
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
      <div className="cx-gifs">
        {items?.map((g) => (
          <button key={g.token} type="button" className="cx-gif" title={g.title} onClick={() => onPick(g)}>
            <img src={g.preview} alt={g.title || 'GIF'} loading="lazy" referrerPolicy="no-referrer" style={{ aspectRatio: `${g.w} / ${g.h}` }} />
          </button>
        ))}
      </div>
      {items && !items.length && !busy ? <p className="cx-empty">Ничего не нашлось</p> : null}
      {next && items?.length ? <button type="button" className="btn ghost sm cx-more" disabled={busy} onClick={() => void load(q.trim(), next)}>Ещё</button> : null}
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
      <button type="button" className={'cx-btn' + (open === 'emoji' ? ' on' : '')} aria-label="Эмодзи" aria-expanded={open === 'emoji'} title="Эмодзи" onClick={() => setOpen(open === 'emoji' ? null : 'emoji')}>😊</button>
      {gif && onGif ? <button type="button" className={'cx-btn gif' + (open === 'gif' ? ' on' : '')} aria-label="GIF" aria-expanded={open === 'gif'} title="GIF" onClick={() => setOpen(open === 'gif' ? null : 'gif')}>GIF</button> : null}
      <Pop open={open === 'emoji'} onClose={() => setOpen(null)} label="Эмодзи"><EmojiPanel onPick={insert} /></Pop>
      <Pop open={open === 'gif'} onClose={() => setOpen(null)} label="GIF" wide><GifPanel onPick={(g) => { onGif?.(g); setOpen(null); }} /></Pop>
    </span>
  );
}
