import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { apiRequest } from '../lib/api.js';

const TOKEN_STORAGE_KEY = 'flowguard_token';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() =>
    window.localStorage.getItem(TOKEN_STORAGE_KEY)
  );
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() =>
    Boolean(window.localStorage.getItem(TOKEN_STORAGE_KEY))
  );

  const clearSession = useCallback(() => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(
    async (activeToken = token) => {
      if (!activeToken) {
        setUser(null);
        setLoading(false);
        return null;
      }

      setLoading(true);
      try {
        const data = await apiRequest('/api/v1/auth/me', {
          token: activeToken,
        });
        setUser(data.user);
        return data.user;
      } catch {
        clearSession();
        return null;
      } finally {
        setLoading(false);
      }
    },
    [clearSession, token]
  );

  useEffect(() => {
    if (token) {
      refreshUser(token);
    } else {
      setLoading(false);
    }
  }, [token, refreshUser]);

  const login = useCallback(async (email, password) => {
    const data = await apiRequest('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
    });

    window.localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        loading,
        isAuthenticated: Boolean(user && token),
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
