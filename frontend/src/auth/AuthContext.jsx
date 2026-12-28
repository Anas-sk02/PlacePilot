import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getCurrentSessionUser,
  signIn as cognitoSignIn,
  signOutCurrentUser,
} from './cognito';

const AuthContext = createContext(null);

export function AuthProvider({ children, initialUser = undefined }) {
  const [user, setUser] = useState(initialUser === undefined ? null : initialUser);
  const [loading, setLoading] = useState(initialUser === undefined);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const sessionUser = await getCurrentSessionUser();
      setUser(sessionUser);
      return sessionUser;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialUser === undefined) {
      refresh();
    }
  }, [initialUser, refresh]);

  const login = async (email, password) => {
    const signedIn = await cognitoSignIn(email, password);
    setUser(signedIn);
    return signedIn;
  };

  const logout = () => {
    signOutCurrentUser();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
