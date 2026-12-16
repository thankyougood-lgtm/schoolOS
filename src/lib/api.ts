import { useCallback, useEffect, useState } from 'react';
import {
  DEMO_PASSWORD,
  loadAllUsers,
  type User,
} from '../data/auth';

export type Source = 'api' | 'fallback';

export async function fetchOrFallback<T>(
  url: string,
  fallback: T,
): Promise<{ data: T; source: Source }> {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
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

export async function loginUser(
  email: string,
  password: string,
): Promise<User> {
  // TODO: replace with real backend call.
  await new Promise((r) => setTimeout(r, 300));

  const all = loadAllUsers();
  const found = all.find(
    (u) => u.email.toLowerCase() === email.trim().toLowerCase(),
  );
  if (!found) throw new Error('Invalid email or password.');
  if (found.accountStatus === 'pending') {
    throw new Error('Account pending approval — contact SuperAdmin.');
  }
  if (found.accountStatus === 'disabled') {
    throw new Error('Account disabled — contact SysAdmin.');
  }
  if (password !== DEMO_PASSWORD) {
    throw new Error('Invalid email or password.');
  }
  return found;
}
