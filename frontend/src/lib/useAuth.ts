import { useEffect, useState } from 'react';
import { AUTH_EVENT, clearUser, loadUser, type User } from '../data/auth';
import { logoutSession } from './authApi';

export function useAuth() {
  const [user, setUser] = useState<User | null>(() => loadUser());

  useEffect(() => {
    const handler = () => setUser(loadUser());
    window.addEventListener(AUTH_EVENT, handler);
    return () => window.removeEventListener(AUTH_EVENT, handler);
  }, []);

  return {
    user,
    signOut: () => {
      void logoutSession();
      clearUser();
    },
  };
}
