import { ensureCourseForTeacher, loadAllCourses } from './courses';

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

export interface StudentMark {
  studentId: string;
  studentName: string;
  mark: number | null;
  status: 'submitted' | 'in_progress' | 'not_started';
}

const BANK_KEY = 'chschool-exam-bank';

export const COURSES = [
  'Mathematics', 'Physics', 'Chemistry', 'Biology', 'English',
];

const STUDENT_NAMES = [
  'Abebe K.', 'Hana T.', 'Girma A.', 'Sara M.',
  'Yohannes B.', 'Meron S.', 'Dawit G.', 'Tigist H.',
  'Kalkidan W.', 'Samuel D.', 'Marta L.', 'Nati F.',
];

function defaultMocks(): TeacherExam[] {
  return [
    {
      id: 'E-001',
      teacherId: 'T-001',
      title: 'Mathematics Midterm',
      course: 'Mathematics',
      description: 'Midterm covering units 1–4.',
      durationMinutes: 90,
      scheduledStart: '2026-12-20T09:00',
      scheduledEnd: '2026-12-20T10:30',
      status: 'scheduled',
      questions: [
        {
          id: 'Q-001', order: 1,
          prompt: 'Solve the quadratic: $x^2 - 5x + 6 = 0$',
          options: ['$x = 1, 2$', '$x = 2, 3$', '$x = 3, 4$', '$x = -2, -3$'],
          correctOption: 1, points: 5,
        },
        {
          id: 'Q-002', order: 2,
          prompt: 'The discriminant of $ax^2+bx+c=0$ is given by which formula?',
          options: ['$b^2 + 4ac$', '$b^2 - 4ac$', '$4ac - b^2$', '$\\frac{b}{2a}$'],
          correctOption: 1, points: 5,
        },
      ],
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'E-002', teacherId: 'T-002',
      title: 'Physics Quiz 3', course: 'Physics',
      description: 'Electromagnetism quick quiz.',
      durationMinutes: 45, scheduledStart: '', scheduledEnd: '',
      status: 'draft', questions: [],
      createdAt: '2026-12-10T10:00:00Z', updatedAt: '2026-12-10T10:00:00Z',
    },
    {
      id: 'E-003', teacherId: 'T-003',
      title: 'English Composition', course: 'English',
      description: 'Essay structure unit.',
      durationMinutes: 60, scheduledStart: '', scheduledEnd: '',
      status: 'draft', questions: [],
      createdAt: '2026-12-11T10:00:00Z', updatedAt: '2026-12-11T10:00:00Z',
    },
  ];
}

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
    if (!raw) {
      const mocks = defaultMocks();
      const migrated = migrateExamsToCourses(mocks);
      localStorage.setItem(BANK_KEY, JSON.stringify(migrated));
      return migrated;
    }
    const parsed = JSON.parse(raw) as TeacherExam[];
    let changed = false;
    const withTeacher = parsed.map((e) => {
      if (!e.teacherId) {
        changed = true;
        return { ...e, teacherId: 'T-001' };
      }
      return e;
    });
    const migrated = migrateExamsToCourses(withTeacher);
    if (changed || migrated !== withTeacher) {
      localStorage.setItem(BANK_KEY, JSON.stringify(migrated));
    }
    return migrated;
  } catch {
    return defaultMocks();
  }
}

export function loadExamsForTeacher(teacherId: string): TeacherExam[] {
  return loadAllExams().filter((e) => e.teacherId === teacherId);
}

export function loadExamsForCourse(
  teacherId: string,
  courseId: string,
): TeacherExam[] {
  return loadAllExams().filter(
    (e) => e.teacherId === teacherId && e.courseId === courseId,
  );
}

export function saveAllExams(exams: TeacherExam[]): void {
  localStorage.setItem(BANK_KEY, JSON.stringify(exams));
}

export const saveExams = saveAllExams;

export function newExamId(): string {
  const year = new Date().getFullYear();
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `E-${year}-${digits}`;
}

export function generateMockStudents(exam: TeacherExam): StudentMark[] {
  const seed = exam.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return STUDENT_NAMES.map((name, i) => {
    const isSubmitted = (seed + i) % 4 !== 0;
    const studentId = `STU-${String(1000 + i + (seed % 100))}`;
    if (!isSubmitted) {
      return {
        studentId, studentName: name, mark: null,
        status: (seed + i) % 2 === 0 ? 'not_started' : 'in_progress',
      };
    }
    const mark = 55 + ((seed * 7 + i * 13) % 46);
    return { studentId, studentName: name, mark, status: 'submitted' };
  });
}

export function summarizeStudents(students: StudentMark[]) {
  const total = students.length;
  const submitted = students.filter((s) => s.status === 'submitted').length;
  const marks = students.filter((s) => s.mark !== null).map((s) => s.mark as number);
  const avg = marks.length > 0
    ? Math.round(marks.reduce((a, b) => a + b, 0) / marks.length)
    : null;
  const high = marks.length > 0 ? Math.max(...marks) : null;
  const low = marks.length > 0 ? Math.min(...marks) : null;
  return { total, submitted, avg, high, low };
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
  // Silence unused import warning (loadAllCourses is used by ensureCourseForTeacher)
  void loadAllCourses();
}
