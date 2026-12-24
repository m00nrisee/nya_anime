// Горячие клавиши по всему сайту: «?» — справка, «g» и буква — переход в раздел.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from './ui';

export const GO_KEYS: [string, string, string][] = [
  ['h', '/', 'Главная'],
  ['c', '/catalog', 'Каталог'],
  ['s', '/calendar', 'Расписание'],
  ['t', '/tracker', 'Мой список'],
  ['p', '/plan', 'План просмотра'],
  ['n', '/notifications', 'Уведомления'],
  ['m', '/messages', 'Сообщения'],
  ['o', '/community', 'Сообщество'],
  ['r', '/random', 'Случайное аниме'],
  ['u', '/profile', 'Мой профиль'],
];

const OTHER: [string[], string][] = [
  [['/'], 'Поиск'],
  [['Ctrl', 'K'], 'Поиск из любого места (⌘K на Mac)'],
  [['Ctrl', 'Enter'], 'Отправить комментарий или сообщение'],
  [['Esc'], 'Закрыть окно'],
  [['Пробел'], 'Видео: пауза и продолжение'],
  [['F'], 'Видео во весь экран'],
  [['←', '→', '↑'], 'Подбор: «не моё», «в планы», «подробнее»'],
];

/** Набирают текст — клавиши не перехватываем. */
export const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable);
};

export function Hotkeys() {
  const [help, setHelp] = useState(false);
  const nav = useNavigate();
  const pending = useRef(0);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || typing(e.target)) return;
      // Окно уже открыто — справку не наслаиваем
      if (document.querySelector('[role=dialog]') && e.key !== '?') return;
      if (e.key === '?') { e.preventDefault(); setHelp((v) => !v); return; }
      if (pending.current && Date.now() - pending.current < 1200) {
        pending.current = 0;
        const hit = GO_KEYS.find(([key]) => key === e.key.toLowerCase());
        if (hit) { e.preventDefault(); nav(hit[1]); }
        return;
      }
      if (e.key === 'g' || e.key === 'п') pending.current = Date.now();
    };
    const open = () => setHelp(true);
    window.addEventListener('keydown', k);
    window.addEventListener('nya:hotkeys', open);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('nya:hotkeys', open); };
  }, [nav]);
  if (!help) return null;
  return (
    <Modal label="Горячие клавиши" title="Горячие клавиши" onClose={() => setHelp(false)}>
      <div className="hk-grid">
        <section>
          <h3 className="hk-h">Переходы: сначала g, потом буква</h3>
          {GO_KEYS.map(([key, , label]) => (
            <div key={key} className="hk-row"><span>{label}</span><span className="hk-keys"><kbd>g</kbd><kbd>{key}</kbd></span></div>
          ))}
        </section>
        <section>
          <h3 className="hk-h">Везде</h3>
          {OTHER.map(([keys, label]) => (
            <div key={label} className="hk-row"><span>{label}</span><span className="hk-keys">{keys.map((x) => <kbd key={x}>{x}</kbd>)}</span></div>
          ))}
          <div className="hk-row"><span>Эта справка</span><span className="hk-keys"><kbd>?</kbd></span></div>
          <p className="faint" style={{ fontSize: 13, marginTop: 12 }}>Клавиши не срабатывают, пока курсор в поле ввода.</p>
        </section>
      </div>
    </Modal>
  );
}
