// Отметка «знакомство не пройдено» — только в браузере. Окно знакомства показывается, пока отметка «pending».
import { useSyncExternalStore } from 'react';

export const WELCOME_KEY = 'nya:welcome';
const STEP_KEY = 'nya:welcome-step';
const subs = new Set<() => void>();
const read = () => { try { return localStorage.getItem(WELCOME_KEY) === 'pending'; } catch { return false; } };
export const welcomePending = read;
export const setWelcome = (v: 'pending' | 'done') => {
  try { localStorage.setItem(WELCOME_KEY, v); if (v === 'done') localStorage.removeItem(STEP_KEY); } catch { /* приватный режим */ }
  for (const f of subs) f();
};
export const useWelcomePending = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, read, () => false);
/** Шаг запоминается: после привязки Shikimori браузер уходит на другой сайт и возвращается. */
export const savedStep = () => { try { return Math.max(0, Math.min(4, Number(localStorage.getItem(STEP_KEY)) || 0)); } catch { return 0; } };
export const saveStep = (n: number) => { try { localStorage.setItem(STEP_KEY, String(n)); } catch { /* приватный режим */ } };
