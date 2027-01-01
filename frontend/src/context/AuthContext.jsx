import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import authApi from '../services/auth.js';
import { setSocketAuthToken } from '../services/socket.js';

const SESSION_TOKEN_KEY = 'myambulance_session_token';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    try {
      const response = await authApi.getCurrentUser();
      const nextUser = response.data.data.user;
      const nextToken = response.data.data.token;
      if (nextToken) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, nextToken);
        setSocketAuthToken(nextToken);
      }
      setUser(nextUser);
      return nextUser;
    } catch {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      setSocketAuthToken(null);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { refreshUser(); }, []);

  const value = useMemo(() => ({
    user,
    loading,
    isAuthenticated: Boolean(user),
    login: async (payload) => {
      const response = await authApi.login(payload);
      const nextUser = response.data.data.user;
      const nextToken = response.data.data.token;
      if (nextToken) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, nextToken);
        setSocketAuthToken(nextToken);
      }
      setUser(nextUser);
      return nextUser;
    },
    register: async (payload) => {
      const response = await authApi.register(payload);
      // Registration does not issue an auth cookie until the address is verified.
      setUser(null);
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      setSocketAuthToken(null);
      return response.data.data;
    },
    logout: async () => {
      try { await authApi.logout(); } finally { setUser(null); }
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      setSocketAuthToken(null);
    },
    refreshUser,
    updateProfile: async (payload) => {
      const response = await authApi.updateProfile(payload);
      const nextUser = response.data.data.user;
      setUser(nextUser);
      return nextUser;
    }
  }), [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
