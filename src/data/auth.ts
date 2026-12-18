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
  accountStatus: AccountStatus;
  createdAt: string;
  adminId?: string;
  authProvider?: AuthProvider;
}

const daysAgo = (d: number) =>
  new Date(Date.now() - d * 86400_000).toISOString();

export const DEMO_TEACHERS: User[] = [
  { id: 'T-001', name: 'Mr. Tesfaye', email: 'teacher@schoolos.edu', phone: '+251 911 000 001', role: 'teacher', subject: 'Mathematics', accountStatus: 'active', createdAt: daysAgo(30), adminId: '100001', authProvider: 'password' },
  { id: 'T-002', name: 'Ms. Hana', email: 'teacher2@schoolos.edu', phone: '+251 911 000 002', role: 'teacher', subject: 'Physics', accountStatus: 'active', createdAt: daysAgo(28), adminId: '100002', authProvider: 'password' },
  { id: 'T-003', name: 'Mr. Girma', email: 'teacher3@schoolos.edu', phone: '+251 911 000 003', role: 'teacher', subject: 'English', accountStatus: 'active', createdAt: daysAgo(25), adminId: '100003', authProvider: 'password' },
];

export const DEMO_SUPER_ADMINS: User[] = [
  { id: 'SA-001', name: 'Selam Bekele', email: 'superadmin@schoolos.edu', phone: '+251 911 000 010', role: 'super-admin', accountStatus: 'active', createdAt: daysAgo(40), adminId: '200001', authProvider: 'password' },
];

export const DEMO_SYS_ADMINS: User[] = [
  { id: 'SY-001', name: 'Dawit Tadesse', email: 'sysadmin@schoolos.edu', phone: '+251 911 000 011', role: 'sys-admin', accountStatus: 'active', createdAt: daysAgo(40), adminId: '300001', authProvider: 'password' },
];

export const DEMO_STUDENTS: User[] = [
  { id: 'STU-1001', name: 'Abebe K.', email: 'abebe.k@schoolos.edu', phone: '+251 911 000 201', role: 'student', grade: 'Grade 12', accountStatus: 'active', createdAt: daysAgo(50), authProvider: 'password' },
  { id: 'STU-1002', name: 'Hana T.', email: 'hana.t@schoolos.edu', phone: '+251 911 000 202', role: 'student', grade: 'Grade 12', accountStatus: 'active', createdAt: daysAgo(50), authProvider: 'password' },
];

export const DEMO_LOGIN_ACCOUNTS: User[] = [
  ...DEMO_TEACHERS,
  ...DEMO_SUPER_ADMINS,
  ...DEMO_SYS_ADMINS,
  ...DEMO_STUDENTS,
];

const EXTRA_SEED_USERS: User[] = [
  { id: 'T-PENDING-1', name: 'Ms. Frehiwot', email: 'frehiwot@schoolos.edu', phone: '+251 911 000 101', role: 'teacher', subject: 'Chemistry', accountStatus: 'pending', createdAt: daysAgo(2), authProvider: 'password' },
  { id: 'T-PENDING-2', name: 'Mr. Bekele', email: 'bekele@schoolos.edu', phone: '+251 911 000 102', role: 'teacher', subject: 'Biology', accountStatus: 'pending', createdAt: daysAgo(1), authProvider: 'password' },
  { id: 'T-PENDING-3', name: 'Ms. Almaz', email: 'almaz@schoolos.edu', phone: '+251 911 000 103', role: 'teacher', subject: 'Geography', accountStatus: 'pending', createdAt: daysAgo(0), authProvider: 'password' },
  { id: 'STU-1003', name: 'Girma A.', email: 'girma.a@schoolos.edu', phone: '+251 911 000 203', role: 'student', grade: 'Grade 11', accountStatus: 'active', createdAt: daysAgo(48), authProvider: 'password' },
  { id: 'STU-1004', name: 'Sara M.', email: 'sara.m@schoolos.edu', phone: '+251 911 000 204', role: 'student', grade: 'Grade 12', accountStatus: 'active', createdAt: daysAgo(48), authProvider: 'password' },
  { id: 'STU-1005', name: 'Yohannes B.', email: 'yohannes.b@schoolos.edu', phone: '+251 911 000 205', role: 'student', grade: 'Grade 11', accountStatus: 'active', createdAt: daysAgo(45), authProvider: 'password' },
  { id: 'STU-1006', name: 'Meron S.', email: 'meron.s@schoolos.edu', phone: '+251 911 000 206', role: 'student', grade: 'Grade 12', accountStatus: 'active', createdAt: daysAgo(45), authProvider: 'password' },
  { id: 'T-DISABLED-1', name: 'Mr. Former', email: 'former@schoolos.edu', phone: '+251 911 000 301', role: 'teacher', subject: 'History', accountStatus: 'disabled', createdAt: daysAgo(90), authProvider: 'password' },
];

export const ALL_DEMO_USERS: User[] = [
  ...DEMO_LOGIN_ACCOUNTS,
  ...EXTRA_SEED_USERS,
];

export const DEMO_PASSWORD = '123456';
export const DEMO_USER: User = DEMO_TEACHERS[0];

const USERS_KEY = 'chschool-users';

const DEMO_STUDENT_GRADES: Record<string, string> = {
  'STU-1001': 'Grade 12',
  'STU-1002': 'Grade 12',
  'STU-1003': 'Grade 11',
  'STU-1004': 'Grade 12',
  'STU-1005': 'Grade 11',
  'STU-1006': 'Grade 12',
};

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

          if (!out.grade && DEMO_STUDENT_GRADES[out.id]) {
            out.grade = DEMO_STUDENT_GRADES[out.id];
            changed = true;
          }
        }
        return out;
      });
      if (changed) localStorage.setItem(USERS_KEY, JSON.stringify(fixed));
      return fixed;
    }
  } catch { /* ignore */ }
  localStorage.setItem(USERS_KEY, JSON.stringify(ALL_DEMO_USERS));
  return [...ALL_DEMO_USERS];
}

export function saveAllUsers(users: User[]): void {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export function addUser(user: User): void {
  const all = loadAllUsers();
  saveAllUsers([user, ...all]);
}

export function updateUser(id: string, patch: Partial<User>): void {
  const all = loadAllUsers();
  saveAllUsers(all.map((u) => (u.id === id ? { ...u, ...patch } : u)));
}

export function deleteUser(id: string): void {
  const all = loadAllUsers();
  saveAllUsers(all.filter((u) => u.id !== id));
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

export function findUserByEmail(email: string): User | undefined {
  const e = normalizeEmail(email);
  if (!e) return undefined;
  return loadAllUsers().find((u) => normalizeEmail(u.email) === e);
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
