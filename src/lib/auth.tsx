import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '../../shared/types';
import { api } from './api';
import { setZone } from './zone';
import { adoptAccountPrefs } from './prefs';

type AuthT = { user: User | null; ready: boolean; setUser: (u: User | null) => void; refresh: () => Promise<void>; logout: () => Promise<void> };
const Ctx = createContext<AuthT>({ user: null, ready: false, setUser: () => {}, refresh: async () => {}, logout: async () => {} });
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserRaw] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  // Часовой пояс меняем до отрисовки, чтобы все времена на странице пересчитались сразу
  const setUser = useCallback((u: User | null) => { setZone(u?.tz); adoptAccountPrefs(u ? u.uiPrefs ?? {} : null); setUserRaw(u); }, []);
  const refresh = useCallback(async () => {
    try {
      const r = await api.get<{ user: User | null }>('/api/me');
      setUser(r.user);
    } catch {
      setUser(null);
    } finally {
      setReady(true);
    }
  }, [setUser]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  const logout = useCallback(async () => {
    await api.post('/api/auth/logout').catch(() => {});
    setUser(null);
  }, [setUser]);
  return <Ctx.Provider value={{ user, ready, setUser, refresh, logout }}>{children}</Ctx.Provider>;
}
