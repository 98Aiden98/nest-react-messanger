import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { api, setAuthToken } from '../api/client';
import type { AuthResponse, User } from '../api/types';

type AuthContextValue = {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem('auth_token'),
  );
  const [loading, setLoading] = useState<boolean>(true);

  const persistAuth = useCallback((data: AuthResponse) => {
    setUser(data.user);
    setToken(data.token);
    setAuthToken(data.token);
    localStorage.setItem('auth_token', data.token);
    if (data.user?.id) {
      localStorage.setItem(
        `last_seen_snapshot_${data.user.id}`,
        data.user.lastSeenAt ?? '',
      );
    }
  }, []);

  const logout = useCallback(() => {
    if (user?.id) {
      localStorage.removeItem(`last_seen_snapshot_${user.id}`);
      localStorage.removeItem(`messenger_last_read_${user.id}`);
    }
    setUser(null);
    setToken(null);
    setAuthToken(null);
    localStorage.removeItem('auth_token');
  }, [user?.id]);

  const refreshProfile = useCallback(async () => {
    if (!token) return;
    try {
      const { data } = await api.get<User>('/users/me');
      const snapshot =
        localStorage.getItem(`last_seen_snapshot_${data.id}`) ||
        (user?.id ? localStorage.getItem(`last_seen_snapshot_${user.id}`) : null);
      const merged: User = snapshot ? { ...data, lastSeenAt: snapshot } : data;
      setUser(merged);
    } catch (error) {
      logout();
    }
  }, [logout, token, user?.id]);

  const login = useCallback(
    async (email: string, password: string) => {
      const { data } = await api.post<AuthResponse>('/auth/login', {
        email,
        password,
      });
      persistAuth(data);
    },
    [persistAuth],
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const { data } = await api.post<AuthResponse>('/auth/register', {
        name,
        email,
        password,
      });
      persistAuth(data);
    },
    [persistAuth],
  );

  useEffect(() => {
    setAuthToken(token);
    if (!token) {
      setLoading(false);
      return;
    }

    // Если пользователь уже есть (например, только что залогинился),
    // не перетираем lastSeen свежим значением из /me
    if (user) {
      setLoading(false);
      return;
    }

    refreshProfile().finally(() => setLoading(false));
  }, [refreshProfile, token, user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      loading,
      login,
      register,
      logout,
      refreshProfile,
    }),
    [user, token, loading, login, register, logout, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};
