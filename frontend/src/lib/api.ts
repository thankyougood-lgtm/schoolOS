import { useCallback, useEffect, useState } from 'react';
import type { Role, User } from '../data/auth';
import {
  apiFetch,
  loginWithPassword,
  registerAccount,
} from './authApi';

export type Source = 'api' | 'fallback';

export async function fetchOrFallback<T>(
  url: string,
  fallback: T,
): Promise<{ data: T; source: Source }> {
  try {
    const res = await apiFetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) throw new Error('Not JSON');
    return { data: (await res.json()) as T, source: 'api' };
  } catch {
    return { data: fallback, source: 'fallback' };
  }
}

export function useFetch<T>(url: string, fallback: T) {
  const [data, setData] = useState<T | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    fetchOrFallback<T>(url, fallback).then((r) => {
      setData(r.data);
      setSource(r.source);
      setLoading(false);
    });
  }, [url]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, source, loading, retry: load };
}

/** Sign in with email and password. The backend returns JWT tokens. */
export async function loginUser(email: string, password: string): Promise<User> {
  return loginWithPassword(email, password);
}

/** Create a self-registration account. Students activate now; teachers await approval. */
export async function registerUser(
  email: string,
  password: string,
  role: Extract<Role, 'student' | 'teacher'>,
): Promise<User> {
  return registerAccount(email, password, role);
}
