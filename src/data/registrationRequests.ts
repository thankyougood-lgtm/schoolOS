export type RegistrationKind = 'student' | 'teacher' | 'super-admin' | 'sys-admin';

export interface RegistrationRequest {
  id: string;
  kind: RegistrationKind;
  fullName: string;
  email: string;
  phone: string;
  // Student-specific
  dob?: string;
  grade?: string;
  guardianName?: string;
  guardianPhone?: string;
  // Teacher-specific
  fatherName?: string;
  courses?: string[];
  submittedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  assignedId?: string;
  processedAt?: string;
  processedBy?: string;
}

const REQ_KEY = 'chschool-registration-requests';

const hoursAgo = (h: number) =>
  new Date(Date.now() - h * 3600_000).toISOString();

function seed(): RegistrationRequest[] {
  return [
    {
      id: 'RR-001',
      kind: 'student',
      fullName: 'Liya Bekele',
      email: 'liya.bekele@example.com',
      phone: '+251 911 555 101',
      dob: '2009-04-12',
      grade: 'Grade 10',
      guardianName: 'Bekele Alemu',
      guardianPhone: '+251 911 555 102',
      submittedAt: hoursAgo(6),
      status: 'pending',
    },
    {
      id: 'RR-T-001',
      kind: 'teacher',
      fullName: 'Abebe Tesfaye',
      fatherName: 'Tesfaye Bekele',
      email: 'abebe.t@schoolos.edu',
      phone: '+251 911 555 201',
      courses: ['Mathematics', 'Physics'],
      submittedAt: hoursAgo(4),
      status: 'pending',
    },
    {
      id: 'RR-SA-001',
      kind: 'super-admin',
      fullName: 'Tigist Hailu',
      email: 'tigist.h@schoolos.edu',
      phone: '+251 911 555 301',
      submittedAt: hoursAgo(3),
      status: 'pending',
    },
    {
      id: 'RR-SY-001',
      kind: 'sys-admin',
      fullName: 'Daniel Alemu',
      email: 'daniel.a@schoolos.edu',
      phone: '+251 911 555 401',
      submittedAt: hoursAgo(2),
      status: 'pending',
    },
  ];
}

export function loadRequests(): RegistrationRequest[] {
  try {
    const raw = localStorage.getItem(REQ_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RegistrationRequest>[];
      const list = parsed.map((r) => ({
        ...r,
        kind: (r.kind ?? 'student') as RegistrationKind,
      })) as RegistrationRequest[];

      // One-time migration: seed any kinds missing (e.g. sys-admin added later)
      const existingKinds = new Set(list.map((r) => r.kind));
      let changed = false;
      for (const s of seed()) {
        if (!existingKinds.has(s.kind)) {
          list.push({
            ...s,
            id: `${s.id}-${Date.now().toString().slice(-4)}`,
          });
          changed = true;
        }
      }
      if (changed) localStorage.setItem(REQ_KEY, JSON.stringify(list));
      return list;
    }
  } catch { /* ignore */ }
  const s = seed();
  localStorage.setItem(REQ_KEY, JSON.stringify(s));
  return s;
}

export function saveRequests(list: RegistrationRequest[]): void {
  localStorage.setItem(REQ_KEY, JSON.stringify(list));
}

export function addRequest(req: RegistrationRequest): void {
  const all = loadRequests();
  saveRequests([req, ...all]);
}

export function newRequestId(): string {
  return `RR-${Date.now().toString().slice(-5)}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
}

export function updateRequest(
  id: string,
  patch: Partial<RegistrationRequest>,
): void {
  const all = loadRequests();
  saveRequests(all.map((r) => (r.id === id ? { ...r, ...patch } : r)));
}

export function generateStudentId(existing: Set<string>): string {
  const year = new Date().getFullYear();
  for (let i = 0; i < 60; i++) {
    const digits = Math.floor(1000 + Math.random() * 9000);
    const candidate = `STU-${year}-${digits}`;
    if (!existing.has(candidate.toLowerCase())) return candidate;
  }
  return `STU-${year}-${Date.now().toString().slice(-4)}`;
}

export function generateAdminId(
  role: 'teacher' | 'super-admin' | 'sys-admin',
  existing: Set<string>,
): string {
  const prefix = role === 'teacher' ? '1' : role === 'super-admin' ? '2' : '3';
  for (let i = 0; i < 100; i++) {
    const num = Math.floor(10000 + Math.random() * 90000);
    const candidate = `${prefix}${num}`;
    if (!existing.has(candidate.toLowerCase())) return candidate;
  }
  return `${prefix}${Date.now().toString().slice(-5)}`;
}
