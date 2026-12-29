import { ensureCourseForTeacher } from './courses';

export type ExamStatus = 'draft' | 'scheduled' | 'armed' | 'live' | 'ended';

export interface Question {
  id: string;
  order: number;
  prompt: string;
  options: [string, string, string, string];
  correctOption: 0 | 1 | 2 | 3;
  points: number;
  imageBase64?: string;
}

export interface TeacherExam {
  id: string;
  teacherId: string;
  courseId?: string;
  course: string;
  title: string;
  description: string;
  durationMinutes: number;
  scheduledStart: string;
  scheduledEnd: string;
  effectiveEndAt?: string;
  startedAt?: string;
  examCode?: string;
  status: ExamStatus;
  questions: Question[];
  createdAt: string;
  updatedAt: string;
}

const BANK_KEY = 'chschool-exam-bank';

function migrateExamsToCourses(exams: TeacherExam[]): TeacherExam[] {
  let changed = false;
  const migrated = exams.map((e) => {
    if (!e.courseId && e.course && e.teacherId) {
      const course = ensureCourseForTeacher(e.course, e.teacherId);
      changed = true;
      return { ...e, courseId: course.id };
    }
    return e;
  });
  return changed ? migrated : exams;
}

export function loadAllExams(): TeacherExam[] {
  try {
    const raw = localStorage.getItem(BANK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TeacherExam[];
    const withTeacher = parsed.filter((e) => e.teacherId);
    const migrated = migrateExamsToCourses(withTeacher);
    if (withTeacher.length !== parsed.length || migrated !== withTeacher) {
      localStorage.setItem(BANK_KEY, JSON.stringify(migrated));
    }
    return migrated;
  } catch {
    return [];
  }
}

export function saveAllExams(exams: TeacherExam[]): void {
  localStorage.setItem(BANK_KEY, JSON.stringify(exams));
}

export function newExamId(): string {
  const year = new Date().getFullYear();
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `E-${year}-${digits}`;
}

// Ensures every teacher who has a `subject` also has a matching Course record.
export function migrateTeachersToCourses(
  users: { id: string; role: string; subject?: string }[],
): void {
  for (const u of users) {
    if (u.role === 'teacher' && u.subject) {
      ensureCourseForTeacher(u.subject, u.id);
    }
  }
}
