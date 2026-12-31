import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { apiFetch } from '../../lib/authApi';

interface ApiUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  status: string;
  created_at: string;
}

const ROLE_LABELS: Record<string, string> = {
  student: 'Students',
  teacher: 'Teachers',
  super_admin: 'SuperAdmins',
  system_admin: 'SysAdmins',
};

export default function ClassesSection() {
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/admin/users');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setUsers((await res.json()) as ApiUser[]);
      setError(null);
    } catch {
      setError('Could not load users from the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const roles = ['student', 'teacher', 'super_admin', 'system_admin'];

  return (
    <div className="sys-section">
      <div className="sys-section-head">
        <h2>Classes &amp; Courses</h2>
        <div className="sys-head-actions">
          <Button size="sm" variant="ghost" onClick={() => void load()}>Refresh</Button>
        </div>
      </div>

      <div className="sys-note">
        Accounts grouped by role. SysAdmin manages auth and accounts only — no
        access to exams, questions, or results.
      </div>

      {error && <div className="sys-error" role="alert">{error}</div>}
      {loading && users.length === 0 && <Card><p className="sys-empty">Loading…</p></Card>}

      <div className="sc-grid">
        {roles.map((role) => {
          const members = users.filter((u) => u.role === role);
          const isOpen = expanded === role;
          return (
            <div className="sc-card" key={role}>
              <div className="sc-card__head">
                <div>
                  <div className="sc-card__name">{ROLE_LABELS[role]}</div>
                  <div className="sc-card__desc">
                    {members.filter((m) => m.status === 'active').length} active
                  </div>
                </div>
                <span className="sc-card__count">{members.length}</span>
              </div>
              <div className="sc-card__actions">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setExpanded(isOpen ? null : role)}
                  disabled={members.length === 0}
                >
                  {isOpen ? 'Hide' : 'View'}
                </Button>
              </div>
              {isOpen && (
                <ul className="sc-card__members">
                  {members.map((m) => (
                    <li key={m.id} className="sc-card__member">
                      <div className="sc-card__member-info">
                        <div className="sc-card__member-name">{m.full_name || m.email}</div>
                        <div className="sc-card__member-meta">
                          {m.email} · {m.status}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
