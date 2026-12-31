import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { PageContainer } from '../components/layout/PageContainer';
import { useAuth } from '../lib/useAuth';
import { apiJson } from '../lib/authApi';
import './ExamEntryPage.css';

const navItems = [
  { to: 'create', label: 'Create New Exam', icon: 'plus' as const },
  { to: 'bank', label: 'Exam Bank', icon: 'list' as const },
  { to: 'live', label: 'Live Exam', icon: 'eye' as const },
  { to: 'result', label: 'Student Results', icon: 'chart' as const },
];

export interface ApiCourse {
  id: string;
  teacher_id: string;
  title: string;
  description: string;
}

export interface ExamEntryOutletContext {
  activeCourse: ApiCourse;
  courses: ApiCourse[];
  teacherId: string;
  reloadCourses: () => Promise<void>;
}

export default function ExamEntryPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const teacherId = user?.id ?? '';

  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [activeCourseId, setActiveCourseId] = useState<string>('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [showNewCourse, setShowNewCourse] = useState(false);
  const [courseTitle, setCourseTitle] = useState('');
  const [courseDescription, setCourseDescription] = useState('');
  const [courseError, setCourseError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await apiJson<ApiCourse[]>('/courses');
      setCourses(list);
      setActiveCourseId((current) => {
        if (current && list.some((c) => c.id === current)) return current;
        return list.length > 0 ? list[0].id : '';
      });
    } catch {
      setLoadError('Could not load your courses from the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'teacher') void loadCourses();
  }, [user?.role, loadCourses]);

  async function createCourse(e: FormEvent) {
    e.preventDefault();
    if (courseTitle.trim().length < 2) {
      setCourseError('Course title must be at least 2 characters.');
      return;
    }
    setCreating(true);
    setCourseError(null);
    try {
      const created = await apiJson<ApiCourse>('/courses', {
        method: 'POST',
        body: JSON.stringify({
          title: courseTitle.trim(),
          description: courseDescription.trim(),
        }),
      });
      setCourseTitle('');
      setCourseDescription('');
      setShowNewCourse(false);
      await loadCourses();
      setActiveCourseId(created.id);
    } catch (err) {
      setCourseError(err instanceof Error ? err.message : 'Could not create the course.');
    } finally {
      setCreating(false);
    }
  }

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
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              Sign Out
            </Button>
          </header>

          {loadError && <div className="ee-note" role="alert">{loadError}</div>}

          {loading && courses.length === 0 ? (
            <Card><p className="ee-empty">Loading courses…</p></Card>
          ) : courses.length === 0 ? (
            <Card>
              <p className="ee-empty">
                No courses yet. Create a course to start building exams.
              </p>
              <Button size="sm" onClick={() => setShowNewCourse(true)}>
                + New Course
              </Button>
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
                <Button size="sm" variant="outline" onClick={() => setShowNewCourse(true)}>
                  + Course
                </Button>
              </div>

              {activeCourse && (
                <div className="ee-course-meta">
                  Course ID: <code>{activeCourse.id}</code> · Title:{' '}
                  <strong>{activeCourse.title}</strong>
                </div>
              )}

              {activeCourse && (
                <div className="ee-content">
                  <Outlet
                    context={
                      {
                        activeCourse,
                        courses,
                        teacherId,
                        reloadCourses: loadCourses,
                      } as ExamEntryOutletContext
                    }
                  />
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <Modal
        open={showNewCourse}
        onClose={() => setShowNewCourse(false)}
        title="Create a course"
      >
        <form onSubmit={createCourse}>
          <div className="form-field">
            <label htmlFor="nc-title">Course title</label>
            <input
              id="nc-title"
              className="form-input"
              value={courseTitle}
              onChange={(e) => setCourseTitle(e.target.value)}
              autoFocus
            />
          </div>
          <div className="form-field">
            <label htmlFor="nc-desc">Description (optional)</label>
            <input
              id="nc-desc"
              className="form-input"
              value={courseDescription}
              onChange={(e) => setCourseDescription(e.target.value)}
            />
          </div>
          {courseError && <div className="form-error" role="alert">{courseError}</div>}
          <div className="form-actions">
            <Button type="button" variant="ghost" onClick={() => setShowNewCourse(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? 'Creating…' : 'Create'}
            </Button>
          </div>
        </form>
      </Modal>
    </main>
  );
}
