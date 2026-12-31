import { useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { apiJson } from '../../lib/authApi';

interface ApiCourse {
  id: string;
  teacher_id: string;
  title: string;
  description: string;
}

export default function CoursesSection() {
  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await apiJson<ApiCourse[]>('/courses');
        if (active) setCourses(data);
      } catch {
        if (active) setError('Could not load courses from the server.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>All Courses</h2>
      </div>

      {error && <div className="sa-note" role="alert">{error}</div>}

      {loading ? (
        <Card><p className="sa-empty">Loading courses…</p></Card>
      ) : courses.length === 0 ? (
        <Card><p className="sa-empty">No courses yet.</p></Card>
      ) : (
        <Card>
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Description</th>
                  <th>Teacher ID</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => (
                  <tr key={c.id}>
                    <td>{c.title}</td>
                    <td>{c.description || '—'}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{c.teacher_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
