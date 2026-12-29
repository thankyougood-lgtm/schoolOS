import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { apiFetch } from '../../lib/authApi';

interface PendingTeacher {
  id: string;
  email: string;
  status: string;
  created_at: string;
}

export default function TeacherApprovalsSection() {
  const [teachers, setTeachers] = useState<PendingTeacher[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/admin/teachers/pending');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setTeachers((await res.json()) as PendingTeacher[]);
      setLoadError(null);
    } catch {
      setLoadError('Could not load teacher sign-ups from the server.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function approve(id: string) {
    setBusyId(id);
    let message: string;
    try {
      const res = await apiFetch(`/admin/teachers/${id}/approve`, { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      message = 'Teacher account approved.';
    } catch {
      message = 'Could not approve the teacher account.';
    }
    await load();
    setBusyId(null);
    setNotice(message);
    setTimeout(() => setNotice(null), 4000);
  }

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>Teacher Approvals</h2>
      </div>

      <div className="sa-note">
        Teacher sign-ups wait here until a SuperAdmin approves them. A SysAdmin
        cannot approve teachers.
      </div>

      {notice && <div className="sa-note" role="status">{notice}</div>}

      {loadError ? (
        <Card><p>{loadError}</p></Card>
      ) : teachers.length === 0 ? (
        <Card><p>No teacher sign-ups are waiting for approval.</p></Card>
      ) : (
        <Card>
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Status</th>
                  <th>Signed up</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((t) => (
                  <tr key={t.id}>
                    <td>{t.email}</td>
                    <td><span className="sa-badge sa-badge--scheduled">{t.status}</span></td>
                    <td style={{ fontSize: 12 }}>
                      {new Date(t.created_at).toLocaleString()}
                    </td>
                    <td>
                      <Button
                        size="sm"
                        disabled={busyId === t.id}
                        onClick={() => void approve(t.id)}
                      >
                        {busyId === t.id ? 'Approving…' : 'Approve'}
                      </Button>
                    </td>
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
