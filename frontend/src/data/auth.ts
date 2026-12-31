export type Role = 'student' | 'teacher' | 'super-admin' | 'sys-admin';
export type AccountStatus = 'pending' | 'active' | 'disabled';
export type AuthProvider = 'password' | 'google' | 'apple' | 'school-id';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  subject?: string;
  grade?: string;
  section?: string;
  dateOfBirth?: string;
  guardianName?: string;
  guardianPhone?: string;
  fatherName?: string;
  accountStatus: AccountStatus;
  createdAt: string;
  adminId?: string;
  authProvider?: AuthProvider;
}

const USERS_KEY = 'chschool-users';

export function normalizePhone(phone: string): string {
  return phone.replace(/[\s\-()]/g, '').trim();
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isPrivileged(role: Role): boolean {
  return role === 'teacher' || role === 'super-admin' || role === 'sys-admin';
}

function deriveAdminId(u: User): string {
  const digits = u.id.replace(/\D/g, '').slice(-5).padStart(5, '0');
  const prefix = u.role === 'super-admin' ? '2' : u.role === 'sys-admin' ? '3' : '1';
  return `${prefix}${digits}`;
}

export function loadAllUsers(): User[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<User>[];
      let changed = false;
      const fixed = parsed.map((u) => {
        const role = (u.role ?? 'student') as Role;
        const out: User = {
          id: u.id ?? 'unknown',
          name: u.name ?? 'Unknown',
          email: u.email ?? '',
          phone: u.phone ?? '',
          role,
          subject: u.subject,
          grade: u.grade,
          accountStatus: (u.accountStatus ?? 'active') as AccountStatus,
          createdAt: u.createdAt ?? new Date().toISOString(),
          adminId: u.adminId,
          authProvider: (u.authProvider ?? 'password') as AuthProvider,
        };
        if (!out.adminId && isPrivileged(role)) {
          out.adminId = deriveAdminId(out);
          changed = true;
        }
        if (!u.authProvider) changed = true;

        // Backfill grade for students without one
        if (out.role === 'student' && !out.grade) {
          try {
            const regKey = `chschool-registration-${out.id}`;
            const regRaw = localStorage.getItem(regKey);
            if (regRaw) {
              const reg = JSON.parse(regRaw) as { grade?: string };
              if (reg.grade) {
                out.grade = reg.grade;
                changed = true;
              }
            }
          } catch { /* ignore */ }

        }
        return out;
      });
      if (changed) localStorage.setItem(USERS_KEY, JSON.stringify(fixed));
      return fixed;
    }
  } catch { /* ignore */ }
  return [];
}

export function saveAllUsers(users: User[]): void {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export function updateUser(id: string, patch: Partial<User>): void {
  const all = loadAllUsers();
  saveAllUsers(all.map((u) => (u.id === id ? { ...u, ...patch } : u)));
}

export function findUserByEmailOrPhone(
  email: string,
  phone: string,
  excludeId?: string,
): { byEmail?: User; byPhone?: User } {
  const all = loadAllUsers().filter((u) => u.id !== excludeId);
  const e = normalizeEmail(email);
  const p = normalizePhone(phone);
  const byEmail = e ? all.find((u) => normalizeEmail(u.email) === e) : undefined;
  const byPhone = p ? all.find((u) => u.phone && normalizePhone(u.phone) === p) : undefined;
  return { byEmail, byPhone };
}

const AUTH_KEY = 'chschool-user';
export const AUTH_EVENT = 'chschool-auth-change';

export function loadUser(): User | null {
  try {
    const raw = sessionStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<User>;
    return {
      id: p.id ?? 'unknown',
      name: p.name ?? 'User',
      email: p.email ?? '',
      phone: p.phone ?? '',
      role: (p.role ?? 'student') as Role,
      subject: p.subject,
      grade: p.grade,
      section: p.section,
      dateOfBirth: p.dateOfBirth,
      guardianName: p.guardianName,
      guardianPhone: p.guardianPhone,
      fatherName: p.fatherName,
      accountStatus: (p.accountStatus ?? 'active') as AccountStatus,
      createdAt: p.createdAt ?? new Date().toISOString(),
      adminId: p.adminId,
      authProvider: (p.authProvider ?? 'password') as AuthProvider,
    };
  } catch {
    return null;
  }
}

export function saveUser(user: User): void {
  sessionStorage.setItem(AUTH_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event(AUTH_EVENT));
}

export function clearUser(): void {
  sessionStorage.removeItem(AUTH_KEY);
  window.dispatchEvent(new Event(AUTH_EVENT));
}
