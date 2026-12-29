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

export function loadRequests(): RegistrationRequest[] {
  try {
    const raw = localStorage.getItem(REQ_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<RegistrationRequest>[];
    return parsed.map((r) => ({
      ...r,
      kind: (r.kind ?? 'student') as RegistrationKind,
    })) as RegistrationRequest[];
  } catch {
    return [];
  }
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
