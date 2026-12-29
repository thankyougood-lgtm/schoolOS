import type { Role, User, AccountStatus } from '../data/auth';

const API_BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '');

const ACCESS_KEY = 'chschool-access-token';
const REFRESH_KEY = 'chschool-refresh-token';

export interface ApiUser {
  id: string;
  email: string;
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

export function getAccessToken(): string | null {
  return sessionStorage.getItem(ACCESS_KEY);
}

function getRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_KEY);
}

function storeTokens(tokens: TokenResponse): void {
  sessionStorage.setItem(ACCESS_KEY, tokens.access_token);
  sessionStorage.setItem(REFRESH_KEY, tokens.refresh_token);
}

export function clearAuthTokens(): void {
  sessionStorage.removeItem(ACCESS_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
}

export function hasSession(): boolean {
  return Boolean(getAccessToken());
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

export function toAuthUser(apiUser: ApiUser): User {
  return {
    id: apiUser.id,
    name: apiUser.email.split('@')[0],
    email: apiUser.email,
    phone: '',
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

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (response.status === 401 && retry && (await refreshSession())) {
    return request<T>(path, init, false);
  }
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function refreshSession(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  const response = await fetch(`${API_BASE}/auth/refresh`, {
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

export async function loginWithPassword(email: string, password: string): Promise<User> {
  const response = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  if (!response.ok) throw await parseError(response);
  const tokens = (await response.json()) as TokenResponse;
  storeTokens(tokens);
  return toAuthUser(tokens.user);
}

export async function registerAccount(
  email: string,
  password: string,
  role: Role,
): Promise<User> {
  const response = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: email.trim(), password, role: roleToApi(role) }),
  });
  if (!response.ok) throw await parseError(response);
  return toAuthUser((await response.json()) as ApiUser);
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

export async function fetchCurrentUser(): Promise<User> {
  return toAuthUser(await request<ApiUser>('/auth/me', { method: 'GET' }));
}

/** Adds the bearer token and retries once through the refresh endpoint. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = getAccessToken();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (response.status === 401 && (await refreshSession())) {
    const retryHeaders = new Headers(init.headers);
    retryHeaders.set('Accept', 'application/json');
    if (init.body) retryHeaders.set('Content-Type', 'application/json');
    const fresh = getAccessToken();
    if (fresh) retryHeaders.set('Authorization', `Bearer ${fresh}`);
    return fetch(`${API_BASE}${path}`, { ...init, headers: retryHeaders });
  }
  return response;
}
