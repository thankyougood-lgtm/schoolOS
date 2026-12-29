export interface Course {
  id: string;         // CRS-2026-XXXX (unique)
  title: string;
  teacherId: string;
  description?: string;
  createdAt: string;
}

const COURSES_KEY = 'chschool-courses';

export function loadAllCourses(): Course[] {
  try {
    const raw = localStorage.getItem(COURSES_KEY);
    if (raw) return JSON.parse(raw) as Course[];
  } catch { /* ignore */ }
  return [];
}

export function saveAllCourses(courses: Course[]): void {
  localStorage.setItem(COURSES_KEY, JSON.stringify(courses));
}

export function loadCoursesForTeacher(teacherId: string): Course[] {
  return loadAllCourses().filter((c) => c.teacherId === teacherId);
}

export function addCourse(course: Course): void {
  const all = loadAllCourses();
  saveAllCourses([course, ...all]);
}

export function generateCourseId(existing: Set<string>): string {
  const year = new Date().getFullYear();
  for (let i = 0; i < 60; i++) {
    const digits = Math.floor(1000 + Math.random() * 9000);
    const candidate = `CRS-${year}-${digits}`;
    if (!existing.has(candidate.toLowerCase())) return candidate;
  }
  return `CRS-${year}-${Date.now().toString().slice(-4)}`;
}

export function ensureCourseForTeacher(
  title: string,
  teacherId: string,
): Course {
  const all = loadAllCourses();
  const found = all.find(
    (c) =>
      c.teacherId === teacherId &&
      c.title.toLowerCase() === title.trim().toLowerCase(),
  );
  if (found) return found;
  const ids = new Set(all.map((c) => c.id.toLowerCase()));
  const course: Course = {
    id: generateCourseId(ids),
    title: title.trim(),
    teacherId,
    createdAt: new Date().toISOString(),
  };
  saveAllCourses([course, ...all]);
  return course;
}
