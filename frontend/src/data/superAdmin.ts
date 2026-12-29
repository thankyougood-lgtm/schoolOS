import { loadAllUsers, type User } from './auth';
import type { TeacherExam } from './examEntry';

export interface AuditEvent {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface Dispute {
  id: string;
  examId: string;
  examTitle: string;
  studentId: string;
  studentName: string;
  questionNumber: number | null;
  status: 'open' | 'resolved';
  message: string;
  resolution?: string;
  createdAt: string;
}

export interface Course {
  id: string;
  title: string;
  teacherId: string;
  teacherName: string;
  examCount: number;
}

const AUDIT_KEY = 'chschool-audit-log';
const DISPUTE_KEY = 'chschool-disputes';

export function loadAuditLog(): AuditEvent[] {
  try {
    const raw = localStorage.getItem(AUDIT_KEY);
    return raw ? (JSON.parse(raw) as AuditEvent[]) : [];
  } catch {
    return [];
  }
}

export function logAudit(
  actor: User,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown> = {},
): AuditEvent {
  const log = loadAuditLog();
  const event: AuditEvent = {
    id: `A-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actorId: actor.id,
    actorName: actor.name,
    action,
    targetType,
    targetId,
    metadata,
    createdAt: new Date().toISOString(),
  };
  log.unshift(event);
  localStorage.setItem(AUDIT_KEY, JSON.stringify(log));
  return event;
}

export const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Signed in',
  'exam.submit': 'Submitted exam for review',
  'exam.arm': 'Armed exam',
  'exam.start': 'Started exam',
  'exam.end': 'Ended exam',
  'exam.extend': 'Extended exam time',
  'dispute.resolve': 'Resolved dispute',
  'teacher.approve': 'Approved teacher',
};

export function loadDisputes(): Dispute[] {
  try {
    const raw = localStorage.getItem(DISPUTE_KEY);
    return raw ? (JSON.parse(raw) as Dispute[]) : [];
  } catch {
    return [];
  }
}

export function saveDisputes(disputes: Dispute[]): void {
  localStorage.setItem(DISPUTE_KEY, JSON.stringify(disputes));
}

export function deriveCourses(exams: TeacherExam[]): Course[] {
  const users = loadAllUsers();
  const map = new Map<string, Course>();
  for (const ex of exams) {
    const key = `${ex.teacherId}::${ex.course}`;
    const teacher = users.find((u) => u.id === ex.teacherId);
    if (!map.has(key)) {
      map.set(key, {
        id: key,
        title: ex.course,
        teacherId: ex.teacherId,
        teacherName: teacher?.name ?? 'Unknown',
        examCount: 0,
      });
    }
    map.get(key)!.examCount += 1;
  }
  return [...map.values()];
}

export function generateExamCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(
    { length: 6 },
    () => chars[Math.floor(Math.random() * chars.length)],
  ).join('');
}

// Extended action labels for SysAdmin events
Object.assign(ACTION_LABELS, {
  'user.create': 'Created user account',
  'user.approve': 'Approved registration',
  'user.reject': 'Rejected registration',
  'user.disable': 'Disabled account',
  'user.enable': 'Enabled account',
  'user.resetPassword': 'Reset password',
  'platform.pin.create': 'Created platform PIN',
  'platform.pin.rotate': 'Rotated platform PIN',
});

Object.assign(ACTION_LABELS, {
  'group.create': 'Created teacher group',
  'group.update': 'Updated teacher group',
  'group.delete': 'Deleted teacher group',
  'group.distribute': 'Distributed message to group',
});

Object.assign(ACTION_LABELS, {
  'registration.approve': 'Approved student registration & assigned ID',
  'registration.reject': 'Rejected student registration',
});

Object.assign(ACTION_LABELS, {
  'user.grade.change': 'Changed student grade',
  'user.subject.change': 'Changed teacher subject',
});

Object.assign(ACTION_LABELS, {
  'course.create': 'Created course',
  'teacher.register': 'Registered teacher',
  'superadmin.register': 'Registered SuperAdmin',
});

Object.assign(ACTION_LABELS, {
  'sysadmin.register': 'Registered SysAdmin',
});
