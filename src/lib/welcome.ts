// Отметка «знакомство не пройдено» — только в браузере.
export const WELCOME_KEY = 'nya:welcome';
export const welcomePending = () => { try { return localStorage.getItem(WELCOME_KEY) === 'pending'; } catch { return false; } };
export const setWelcome = (v: 'pending' | 'done') => { try { localStorage.setItem(WELCOME_KEY, v); } catch { /* приватный режим */ } };
