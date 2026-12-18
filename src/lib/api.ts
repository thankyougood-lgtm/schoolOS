import { useCallback, useEffect, useState } from 'react';
import {
  DEMO_PASSWORD,
  loadAllUsers,
  saveAllUsers,
  normalizeEmail,
  isPrivileged,
  type User,
  type Role,
  type AuthProvider,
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

export async function loginUser(email: string, password: string): Promise<User> {
  await new Promise((r) => setTimeout(r, 300));
  const all = loadAllUsers();
  const found = all.find(
    (u) => normalizeEmail(u.email) === normalizeEmail(email),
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

// ---------- OAuth (Google / Apple) simulated helpers ----------

export type OAuthLookupStatus =
  | 'not_found'
  | 'found_student'
  | 'found_privileged'
  | 'disabled';

export async function lookupOAuthAccount(email: string): Promise<{
  status: OAuthLookupStatus;
  user?: User;
}> {
  await new Promise((r) => setTimeout(r, 200));
  const found = loadAllUsers().find(
    (u) => normalizeEmail(u.email) === normalizeEmail(email),
  );
  if (!found) return { status: 'not_found' };
  if (found.accountStatus === 'disabled' || found.accountStatus === 'pending') {
    return { status: 'disabled', user: found };
  }
  if (found.role === 'student') return { status: 'found_student', user: found };
  return { status: 'found_privileged', user: found };
}

export async function verifyAdminIdForOAuth(
  userId: string,
  adminId: string,
): Promise<User | null> {
  await new Promise((r) => setTimeout(r, 250));
  const found = loadAllUsers().find((u) => u.id === userId);
  if (!found || !found.adminId) return null;
  if (found.adminId !== adminId.trim()) return null;
  return found;
}

export async function registerOAuthAccount(input: {
  email: string;
  name: string;
  role: Role;
  adminId?: string;
  provider: AuthProvider;
}): Promise<User> {
  await new Promise((r) => setTimeout(r, 300));
  const all = loadAllUsers();
  if (all.some((u) => normalizeEmail(u.email) === normalizeEmail(input.email))) {
    throw new Error('An account with that email already exists.');
  }
  if (isPrivileged(input.role)) {
    if (!input.adminId || input.adminId.trim().length < 4) {
      throw new Error('Admin ID must be at least 4 characters.');
    }
    if (all.some((u) => u.adminId === input.adminId!.trim())) {
      throw new Error('That Admin ID is already in use. Pick another.');
    }
  }
  const prefix =
    input.role === 'student' ? 'STU' :
    input.role === 'teacher' ? 'T' :
    input.role === 'super-admin' ? 'SA' : 'SY';
  const suffix =
    Date.now().toString().slice(-4) +
    Math.random().toString(36).slice(2, 4).toUpperCase();
  const user: User = {
    id: `${prefix}-${suffix}`,
    name: input.name.trim(),
    email: input.email.trim(),
    phone: '',
    role: input.role,
    accountStatus: 'active',
    createdAt: new Date().toISOString(),
    adminId: isPrivileged(input.role) ? input.adminId?.trim() : undefined,
    authProvider: input.provider,
  };
  saveAllUsers([user, ...all]);
  return user;
}

export async function loginByAdminId(name: string, adminId: string): Promise<User> {
  await new Promise((r) => setTimeout(r, 300));
  const all = loadAllUsers();
  const n = name.trim().toLowerCase();
  const id = adminId.trim();
  const found = all.find(
    (u) => u.adminId && u.adminId.trim() === id && u.name.trim().toLowerCase() === n,
  );
  if (!found) throw new Error('No account matches that name and Admin ID.');
  if (found.accountStatus === 'disabled') throw new Error('Account disabled — contact SysAdmin.');
  if (found.accountStatus === 'pending') throw new Error('Account pending approval — contact SuperAdmin.');
  return found;
}

// ---------- Student (Name + Student ID) login ----------

export async function loginStudentWithId(name: string, studentId: string): Promise<User> {
  await new Promise((r) => setTimeout(r, 250));
  const all = loadAllUsers();
  const n = name.trim().toLowerCase();
  const id = studentId.trim().toLowerCase();
  const found = all.find(
    (u) =>
      u.role === 'student' &&
      u.id.trim().toLowerCase() === id &&
      u.name.trim().toLowerCase() === n,
  );
  if (!found) throw new Error('NO_ACCOUNT');
  if (found.accountStatus === 'disabled') throw new Error('ACCOUNT_DISABLED');
  if (found.accountStatus === 'pending') throw new Error('PENDING_APPROVAL');
  return found;
}

// ---------- Teacher / SuperAdmin login via Name + Admin ID ----------

async function loginPrivileged(
  name: string,
  adminId: string,
  role: 'teacher' | 'super-admin' | 'sys-admin',
): Promise<User> {
  await new Promise((r) => setTimeout(r, 250));
  const all = loadAllUsers();
  const n = name.trim().toLowerCase();
  const id = adminId.trim();
  const found = all.find(
    (u) =>
      u.role === role &&
      u.adminId &&
      u.adminId.trim() === id &&
      u.name.trim().toLowerCase() === n,
  );
  if (!found) throw new Error('NO_ACCOUNT');
  if (found.accountStatus === 'disabled') throw new Error('ACCOUNT_DISABLED');
  if (found.accountStatus === 'pending') throw new Error('PENDING_APPROVAL');
  return found;
}

export const loginTeacherWithId = (name: string, teacherId: string) =>
  loginPrivileged(name, teacherId, 'teacher');

export const loginSuperAdminWithId = (name: string, adminId: string) =>
  loginPrivileged(name, adminId, 'super-admin');

export const loginSysAdminWithId = (name: string, adminId: string) =>
  loginPrivileged(name, adminId, 'sys-admin');
