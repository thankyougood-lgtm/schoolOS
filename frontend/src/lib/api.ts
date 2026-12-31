import { useCallback, useEffect, useState } from 'react';
import type { Role, User } from '../data/auth';
import {
  apiFetch,
  loginWithPassword,
  registerAccount,
} from './authApi';

export function useFetch<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    apiFetch(url, { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const contentType = res.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) throw new Error('Not JSON');
        setData((await res.json()) as T);
      })
      .catch(() => {
        setData(null);
        setError('Could not load data from the server.');
      })
      .finally(() => setLoading(false));
  }, [url]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, error, loading, retry: load };
}

/** Sign in with email and password. The backend returns JWT tokens. */
export async function loginUser(email: string, password: string): Promise<User> {
  return loginWithPassword(email, password);
}

/**
 * Create a self-registration account. Students activate now. Teachers wait for
 * a SuperAdmin. The first SysAdmin activates now; later admins wait for a SysAdmin.
 */
export async function registerUser(input: {
  email: string;
  password: string;
  role: Role;
  fullName?: string;
  phone?: string;
  dateOfBirth?: string;
  grade?: string;
  section?: string;
  guardianName?: string;
  guardianPhone?: string;
  fatherName?: string;
}): Promise<User> {
  return registerAccount(input);
}
