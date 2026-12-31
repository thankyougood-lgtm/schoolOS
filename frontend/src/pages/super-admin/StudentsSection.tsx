import { useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { apiJson } from '../../lib/authApi';

interface ApiStudent {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  status: string;
  created_at: string;
}

export default function StudentsSection() {
  const [students, setStudents] = useState<ApiStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await apiJson<ApiStudent[]>('/admin/students');
        if (active) setStudents(data);
      } catch {
        if (active) setError('Could not load students from the server.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>All Students</h2>
      </div>

      {error && <div className="sa-note" role="alert">{error}</div>}

      {loading ? (
        <Card><p className="sa-empty">Loading students…</p></Card>
      ) : students.length === 0 ? (
        <Card><p className="sa-empty">No students yet.</p></Card>
      ) : (
        <Card>
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id}>
                    <td>{s.full_name || '—'}</td>
                    <td>{s.email}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{s.phone || '—'}</td>
                    <td>
                      <span className={`sa-badge sa-badge--${s.status}`}>{s.status}</span>
                    </td>
                    <td style={{ fontSize: 12 }}>{new Date(s.created_at).toLocaleDateString()}</td>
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
