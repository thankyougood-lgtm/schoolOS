import type { Role, User, AccountStatus } from '../data/auth';
import { trackedFetch } from './serverWake';

const configuredApiBase = import.meta.env.VITE_API_URL as string | undefined;
if (!configuredApiBase) {
  throw new Error('VITE_API_URL is not set. Add it to the root .env file.');
}
export const API_BASE = configuredApiBase.replace(/\/$/, '');

const ACCESS_KEY = 'chschool-access-token';
const REFRESH_KEY = 'chschool-refresh-token';

export interface ApiUser {
  id: string;
  email: string;
  full_name?: string;
  phone?: string;
  date_of_birth?: string | null;
  grade?: string;
  section?: string;
  guardian_name?: string;
  guardian_phone?: string;
  father_name?: string;
  role: 'student' | 'teacher' | 'super_admin' | 'system_admin';
  status: AccountStatus;
  created_at: string;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: ApiUser;
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string };
}

export class AuthApiError extends Error {
  code: string;
  status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AuthApiError';
    this.code = code;
    this.status = status;
  }
}

function getAccessToken(): string | null {
  return sessionStorage.getItem(ACCESS_KEY);
}

function getRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_KEY);
}

function storeTokens(tokens: TokenResponse): void {
  sessionStorage.setItem(ACCESS_KEY, tokens.access_token);
  sessionStorage.setItem(REFRESH_KEY, tokens.refresh_token);
}

function clearAuthTokens(): void {
  sessionStorage.removeItem(ACCESS_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
}

function roleFromApi(role: ApiUser['role']): Role {
  if (role === 'super_admin') return 'super-admin';
  if (role === 'system_admin') return 'sys-admin';
  return role;
}

function roleToApi(role: Role): ApiUser['role'] {
  if (role === 'super-admin') return 'super_admin';
  if (role === 'sys-admin') return 'system_admin';
  return role;
}

function toAuthUser(apiUser: ApiUser): User {
  return {
    id: apiUser.id,
    name: apiUser.full_name || apiUser.email.split('@')[0],
    email: apiUser.email,
    phone: apiUser.phone ?? '',
    dateOfBirth: apiUser.date_of_birth ?? '',
    grade: apiUser.grade ?? '',
    section: apiUser.section ?? '',
    guardianName: apiUser.guardian_name ?? '',
    guardianPhone: apiUser.guardian_phone ?? '',
    fatherName: apiUser.father_name ?? '',
    role: roleFromApi(apiUser.role),
    accountStatus: apiUser.status,
    createdAt: apiUser.created_at,
    authProvider: 'password',
  };
}

async function parseError(response: Response): Promise<AuthApiError> {
  let code = 'http_error';
  let message = `Request failed (${response.status})`;
  try {
    const body = (await response.json()) as ErrorEnvelope;
    if (body.error?.code) code = body.error.code;
    if (body.error?.message) message = body.error.message;
  } catch {
    // Keep the generic message when the body is not JSON.
  }
  return new AuthApiError(response.status, code, message);
}

async function request<T>(path: string, init: RequestInit, retry = true): Promise<T> {
  const token = getAccessToken();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await trackedFetch(`${API_BASE}${path}`, { ...init, headers });

  if (response.status === 401 && retry && (await refreshSession())) {
    return request<T>(path, init, false);
  }
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

let refreshInFlight: Promise<boolean> | null = null;

async function doRefresh(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  const response = await trackedFetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  if (!response.ok) {
    clearAuthTokens();
    return false;
  }
  storeTokens((await response.json()) as TokenResponse);
  return true;
}

/** One refresh at a time so parallel 401 responses do not race each other. */
async function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = doRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function loginWithPassword(email: string, password: string): Promise<User> {
  const response = await trackedFetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  if (!response.ok) throw await parseError(response);
  const tokens = (await response.json()) as TokenResponse;
  storeTokens(tokens);
  return toAuthUser(tokens.user);
}

export interface RegisterAccountInput {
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
}

export async function registerAccount({
  email,
  password,
  role,
  fullName = '',
  phone = '',
  dateOfBirth = '',
  grade = '',
  section = '',
  guardianName = '',
  guardianPhone = '',
  fatherName = '',
}: RegisterAccountInput): Promise<User> {
  const response = await trackedFetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      email: email.trim(),
      password,
      role: roleToApi(role),
      full_name: fullName.trim(),
      phone: phone.trim(),
      date_of_birth: dateOfBirth || null,
      grade: grade.trim(),
      section: section.trim(),
      guardian_name: guardianName.trim(),
      guardian_phone: guardianPhone.trim(),
      father_name: fatherName.trim(),
    }),
  });
  if (!response.ok) throw await parseError(response);
  return toAuthUser((await response.json()) as ApiUser);
}

export interface AdminUserInput {
  email: string;
  fullName: string;
  phone: string;
  role: Role;
}

/** SysAdmin creates an account. The backend returns the temporary password once. */
export async function createAdminUser({
  email,
  fullName,
  phone,
  role,
}: AdminUserInput): Promise<{ user: ApiUser; password: string }> {
  return request<{ user: ApiUser; password: string }>('/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      email: email.trim(),
      full_name: fullName.trim(),
      phone: phone.trim(),
      role: roleToApi(role),
    }),
  });
}

/** SysAdmin resets a password. The backend generates and returns it once. */
export async function resetUserPassword(id: string): Promise<string> {
  const body = await request<{ password: string }>(
    `/admin/users/${id}/reset-password`,
    { method: 'POST' },
  );
  return body.password;
}

export async function logoutSession(): Promise<void> {
  try {
    await request<{ status: string }>('/auth/logout', { method: 'POST' });
  } catch {
    // The local tokens are cleared even when the server call fails.
  } finally {
    clearAuthTokens();
  }
}

/** Adds the bearer token and retries once through the refresh endpoint. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = getAccessToken();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await trackedFetch(`${API_BASE}${path}`, { ...init, headers });
  if (response.status === 401 && (await refreshSession())) {
    const retryHeaders = new Headers(init.headers);
    retryHeaders.set('Accept', 'application/json');
    if (init.body) retryHeaders.set('Content-Type', 'application/json');
    const fresh = getAccessToken();
    if (fresh) retryHeaders.set('Authorization', `Bearer ${fresh}`);
    return trackedFetch(`${API_BASE}${path}`, { ...init, headers: retryHeaders });
  }
  return response;
}

/** Call the API and return parsed JSON, throwing an AuthApiError on failure. */
export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, init);
  if (!response.ok) {
    throw await parseError(response);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Read an error envelope from a failed response. */
export async function responseError(response: Response): Promise<AuthApiError> {
  return parseError(response);
}
