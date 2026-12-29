import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { PageContainer } from '../components/layout/PageContainer';
import { useAuth } from '../lib/useAuth';
import {
  loadCoursesForTeacher,
  type Course,
} from '../data/courses';
import { migrateTeachersToCourses } from '../data/examEntry';
import { loadAllUsers } from '../data/auth';
import './ExamEntryPage.css';

const navItems = [
  { to: 'create', label: 'Create New Exam', icon: 'plus' as const },
  { to: 'bank', label: 'Exam Bank', icon: 'list' as const },
  { to: 'result', label: 'Student Results', icon: 'chart' as const },
];

export interface ExamEntryOutletContext {
  activeCourse: Course;
  courses: Course[];
  teacherId: string;
}

export default function ExamEntryPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const teacherId = user?.id ?? '';

  const [courses, setCourses] = useState<Course[]>([]);
  const [activeCourseId, setActiveCourseId] = useState<string>('');

  useEffect(() => {
    if (!teacherId) return;
    // One-time migration: teachers with `subject` get a Course record
    try {
      migrateTeachersToCourses(loadAllUsers());
    } catch { /* ignore */ }
    const list = loadCoursesForTeacher(teacherId);
    setCourses(list);
    const savedKey = `chschool-active-course-${teacherId}`;
    const saved = localStorage.getItem(savedKey);
    if (saved && list.some((c) => c.id === saved)) {
      setActiveCourseId(saved);
    } else if (list.length > 0) {
      setActiveCourseId(list[0].id);
    }
  }, [teacherId]);

  useEffect(() => {
    if (teacherId && activeCourseId) {
      localStorage.setItem(`chschool-active-course-${teacherId}`, activeCourseId);
    }
  }, [teacherId, activeCourseId]);

  const activeCourse = courses.find((c) => c.id === activeCourseId) ?? courses[0] ?? null;

  function handleSignOut() {
    signOut();
    navigate('/', { replace: true });
  }

  if (user?.role !== 'teacher') {
    return (
      <PageContainer>
        <Card>
          <h1 style={{ marginTop: 0, fontSize: 20 }}>Teacher access required</h1>
          <p style={{ color: 'var(--text-muted)' }}>
            Exam Entry is for teachers only. Sign out and sign in with a teacher
            account.
          </p>
          <Button onClick={handleSignOut}>Sign Out</Button>
        </Card>
      </PageContainer>
    );
  }

  return (
    <main className="ee-page">
      <div className="ee-layout">
        <aside className="ee-sidebar" aria-label="Exam entry sections">
          <nav className="ee-nav">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `ee-nav-btn ${isActive ? 'is-active' : ''}`
                }
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        <section className="ee-main">
          <header className="ee-header">
            <div>
              <h1 className="ee-title">Exam Entry</h1>
              <p className="ee-subtitle">
                Signed in as {user?.name ?? 'Teacher'}
                {user?.subject ? ` · ${user.subject}` : ''}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              Sign Out
            </Button>
          </header>

          {courses.length === 0 ? (
            <Card>
              <p className="ee-empty">
                No courses assigned yet. Please contact SysAdmin to have
                courses added to your account.
              </p>
            </Card>
          ) : (
            <>
              <div className="ee-courses" role="tablist" aria-label="My courses">
                {courses.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={c.id === activeCourseId}
                    className={`ee-course-tab ${c.id === activeCourseId ? 'is-active' : ''}`}
                    onClick={() => setActiveCourseId(c.id)}
                    title={c.id}
                  >
                    {c.title}
                  </button>
                ))}
              </div>

              {activeCourse && (
                <div className="ee-course-meta">
                  Course ID: <code>{activeCourse.id}</code> · Title:{' '}
                  <strong>{activeCourse.title}</strong>
                </div>
              )}

              <div className="ee-content">
                <Outlet
                  context={{ activeCourse, courses, teacherId } as ExamEntryOutletContext}
                />
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
