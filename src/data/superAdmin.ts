import { ALL_DEMO_USERS, type User } from './auth';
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
  studentCount: number;
}

export interface Student {
  id: string;
  name: string;
  email: string;
  grade: string;
  attendancePercent: number;
  examsTaken: number;
  enrolledCourses: number;
}

export interface ExamAnalysis {
  examId: string;
  examTitle: string;
  submittedCount: number;
  totalCount: number;
  avgScore: number;
  highScore: number;
  lowScore: number;
  distribution: { range: string; count: number }[];
  avgTimeMinutes: number;
}

const AUDIT_KEY = 'chschool-audit-log';
const DISPUTE_KEY = 'chschool-disputes';

function seedAudit(): AuditEvent[] {
  return [
    {
      id: 'A-seed-1',
      actorId: 'SA-001',
      actorName: 'Selam Bekele',
      action: 'teacher.approve',
      targetType: 'teacher',
      targetId: 'T-001',
      metadata: { teacherName: 'Mr. Tesfaye' },
      createdAt: new Date(Date.now() - 3600_000 * 26).toISOString(),
    },
    {
      id: 'A-seed-2',
      actorId: 'SA-001',
      actorName: 'Selam Bekele',
      action: 'teacher.approve',
      targetType: 'teacher',
      targetId: 'T-002',
      metadata: { teacherName: 'Ms. Hana' },
      createdAt: new Date(Date.now() - 3600_000 * 25).toISOString(),
    },
    {
      id: 'A-seed-3',
      actorId: 'SA-001',
      actorName: 'Selam Bekele',
      action: 'exam.arm',
      targetType: 'exam',
      targetId: 'E-001',
      metadata: { examTitle: 'Mathematics Midterm' },
      createdAt: new Date(Date.now() - 3600_000 * 2).toISOString(),
    },
  ];
}

export function loadAuditLog(): AuditEvent[] {
  try {
    const raw = localStorage.getItem(AUDIT_KEY);
    if (raw) return JSON.parse(raw) as AuditEvent[];
    const seed = seedAudit();
    localStorage.setItem(AUDIT_KEY, JSON.stringify(seed));
    return seed;
  } catch {
    return seedAudit();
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

function seedDisputes(): Dispute[] {
  return [
    {
      id: 'D-001',
      examId: 'E-001',
      examTitle: 'Mathematics Midterm',
      studentId: 'STU-1002',
      studentName: 'Hana T.',
      questionNumber: 2,
      status: 'open',
      message: 'I think option B and D both look correct for the discriminant.',
      createdAt: new Date(Date.now() - 3600_000 * 5).toISOString(),
    },
    {
      id: 'D-002',
      examId: 'E-001',
      examTitle: 'Mathematics Midterm',
      studentId: 'STU-1006',
      studentName: 'Meron S.',
      questionNumber: null,
      status: 'open',
      message: 'My submission did not save — I got an error at the end.',
      createdAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
    },
    {
      id: 'D-003',
      examId: 'E-002',
      examTitle: 'Physics Quiz 3',
      studentId: 'STU-1004',
      studentName: 'Sara M.',
      questionNumber: 1,
      status: 'resolved',
      message: 'Typo in Q1 prompt ("electromagnatism").',
      resolution: 'Teacher corrected the prompt and re-graded.',
      createdAt: new Date(Date.now() - 3600_000 * 48).toISOString(),
    },
  ];
}

export function loadDisputes(): Dispute[] {
  try {
    const raw = localStorage.getItem(DISPUTE_KEY);
    if (raw) return JSON.parse(raw) as Dispute[];
    const seed = seedDisputes();
    localStorage.setItem(DISPUTE_KEY, JSON.stringify(seed));
    return seed;
  } catch {
    return seedDisputes();
  }
}

export function saveDisputes(disputes: Dispute[]): void {
  localStorage.setItem(DISPUTE_KEY, JSON.stringify(disputes));
}

export const MOCK_STUDENTS: Student[] = [
  { id: 'STU-1001', name: 'Abebe K.', email: 'abebe.k@schoolos.edu', grade: 'Grade 12', attendancePercent: 94, examsTaken: 6, enrolledCourses: 4 },
  { id: 'STU-1002', name: 'Hana T.', email: 'hana.t@schoolos.edu', grade: 'Grade 12', attendancePercent: 88, examsTaken: 5, enrolledCourses: 4 },
  { id: 'STU-1003', name: 'Girma A.', email: 'girma.a@schoolos.edu', grade: 'Grade 11', attendancePercent: 76, examsTaken: 4, enrolledCourses: 3 },
  { id: 'STU-1004', name: 'Sara M.', email: 'sara.m@schoolos.edu', grade: 'Grade 12', attendancePercent: 97, examsTaken: 6, enrolledCourses: 4 },
  { id: 'STU-1005', name: 'Yohannes B.', email: 'yohannes.b@schoolos.edu', grade: 'Grade 11', attendancePercent: 62, examsTaken: 3, enrolledCourses: 3 },
  { id: 'STU-1006', name: 'Meron S.', email: 'meron.s@schoolos.edu', grade: 'Grade 12', attendancePercent: 91, examsTaken: 5, enrolledCourses: 4 },
  { id: 'STU-1007', name: 'Dawit G.', email: 'dawit.g@schoolos.edu', grade: 'Grade 10', attendancePercent: 84, examsTaken: 4, enrolledCourses: 3 },
  { id: 'STU-1008', name: 'Tigist H.', email: 'tigist.h@schoolos.edu', grade: 'Grade 12', attendancePercent: 79, examsTaken: 5, enrolledCourses: 4 },
  { id: 'STU-1009', name: 'Kalkidan W.', email: 'kalkidan.w@schoolos.edu', grade: 'Grade 11', attendancePercent: 95, examsTaken: 4, enrolledCourses: 3 },
  { id: 'STU-1010', name: 'Samuel D.', email: 'samuel.d@schoolos.edu', grade: 'Grade 12', attendancePercent: 68, examsTaken: 4, enrolledCourses: 4 },
  { id: 'STU-1011', name: 'Marta L.', email: 'marta.l@schoolos.edu', grade: 'Grade 10', attendancePercent: 92, examsTaken: 3, enrolledCourses: 3 },
  { id: 'STU-1012', name: 'Nati F.', email: 'nati.f@schoolos.edu', grade: 'Grade 11', attendancePercent: 86, examsTaken: 4, enrolledCourses: 3 },
];

export function deriveCourses(exams: TeacherExam[]): Course[] {
  const map = new Map<string, Course>();
  for (const ex of exams) {
    const key = `${ex.teacherId}::${ex.course}`;
    const teacher = ALL_DEMO_USERS.find((u) => u.id === ex.teacherId);
    if (!map.has(key)) {
      map.set(key, {
        id: key,
        title: ex.course,
        teacherId: ex.teacherId,
        teacherName: teacher?.name ?? 'Unknown',
        examCount: 0,
        studentCount: 0,
      });
    }
    map.get(key)!.examCount += 1;
  }
  const courses = [...map.values()];
  for (const c of courses) {
    // Deterministic mock student count per course
    const seed = c.title.length * 7 + c.teacherId.charCodeAt(2);
    c.studentCount = 15 + (seed % 20);
  }
  return courses;
}

export function generateExamCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(
    { length: 6 },
    () => chars[Math.floor(Math.random() * chars.length)],
  ).join('');
}

export function computeAnalysis(exam: TeacherExam): ExamAnalysis {
  const seed = exam.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const totalCount = 12;
  const submittedCount = 4 + (seed % 9);
  const avgScore = 60 + (seed % 25);
  const highScore = Math.min(100, avgScore + 15 + (seed % 10));
  const lowScore = Math.max(0, avgScore - 15 - (seed % 10));
  const distribution = [
    { range: '0–59', count: Math.max(0, Math.floor((totalCount - submittedCount) / 2)) },
    { range: '60–69', count: 2 },
    { range: '70–79', count: 3 },
    { range: '80–89', count: 2 },
    { range: '90–100', count: 1 },
  ];
  const avgTimeMinutes = Math.round(exam.durationMinutes * 0.72);
  return {
    examId: exam.id,
    examTitle: exam.title,
    submittedCount,
    totalCount,
    avgScore,
    highScore,
    lowScore,
    distribution,
    avgTimeMinutes,
  };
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
