export type RegistrationStatus = 'registered' | 'pending' | 'approved';

export interface StudentProfile {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  grade: string;
  guardianName: string;
}

export interface StudentRegistration {
  status: RegistrationStatus;
  studentId: string;
  registeredAt: string;
  courses: { id: string; title: string; teacher: string }[];
}

export type ExamStatus = 'scheduled' | 'live' | 'ended' | 'published';

export interface StudentExam {
  id: string;
  title: string;
  course: string;
  startAt: string;
  durationMinutes: number;
  status: ExamStatus;
}

export interface StudentResult {
  id: string;
  examTitle: string;
  score: number;
  total: number;
  grade: string;
  publishedAt: string;
}

export interface StudentDispute {
  id: string;
  examTitle: string;
  questionNumber: number;
  status: 'open' | 'resolved';
  message: string;
  createdAt: string;
}

export const mockProfile: StudentProfile = {
  id: 'STU-2025-0142',
  fullName: 'Abebe Kebede',
  email: 'abebe.k@schoolos.edu',
  phone: '+251 911 234 567',
  grade: 'Grade 12 — Natural Science',
  guardianName: 'Kebede Alemu',
};

export const mockRegistration: StudentRegistration = {
  status: 'approved',
  studentId: 'STU-2025-0142',
  registeredAt: '2025-09-12T08:30:00Z',
  courses: [
    { id: 'C-01', title: 'Mathematics — Unit 4', teacher: 'Mr. Tesfaye' },
    { id: 'C-02', title: 'Physics — Electromagnetism', teacher: 'Ms. Hana' },
    { id: 'C-03', title: 'English — Composition', teacher: 'Mr. Girma' },
  ],
};

export const mockExams: StudentExam[] = [
  { id: 'E-101', title: 'Maths Midterm', course: 'Mathematics', startAt: '2025-12-20T09:00:00Z', durationMinutes: 90, status: 'scheduled' },
  { id: 'E-102', title: 'Physics Quiz 3', course: 'Physics', startAt: '2025-12-16T13:00:00Z', durationMinutes: 45, status: 'live' },
  { id: 'E-103', title: 'English Essay', course: 'English', startAt: '2025-12-10T10:00:00Z', durationMinutes: 60, status: 'ended' },
  { id: 'E-104', title: 'Chemistry Test', course: 'Chemistry', startAt: '2025-12-05T09:00:00Z', durationMinutes: 60, status: 'published' },
];

export const mockResults: StudentResult[] = [
  { id: 'R-01', examTitle: 'Chemistry Test', score: 42, total: 50, grade: 'A', publishedAt: '2025-12-07T10:00:00Z' },
  { id: 'R-02', examTitle: 'Biology Unit 2', score: 38, total: 50, grade: 'B+', publishedAt: '2025-11-28T10:00:00Z' },
];

export const mockDisputes: StudentDispute[] = [
  {
    id: 'D-01',
    examTitle: 'Biology Unit 2',
    questionNumber: 7,
    status: 'open',
    message: 'I think the answer key for Q7 is incorrect.',
    createdAt: '2025-11-30T14:22:00Z',
  },
];
