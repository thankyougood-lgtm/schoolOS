import { useEffect, useState } from 'react';
import { useFetch } from '../../lib/api';
import { mockProfile, type StudentProfile } from '../../data/studentPortal';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

export default function ProfileSection() {
  const { data, source, loading, retry } = useFetch<StudentProfile>(
    '/api/student/me',
    mockProfile,
  );
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<StudentProfile | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  if (loading || !data || !form) {
    return <div className="sp-loading">Loading profile…</div>;
  }

  function save() {
    setSaved(true);
    setEditing(false);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Profile</h2>
        <div className="sp-head-actions">
          {source === 'fallback' && (
            <Button variant="ghost" size="sm" onClick={retry}>
              Retry
            </Button>
          )}
        </div>
      </div>

      {source === 'fallback' && (
        <div className="sp-note">
          Showing sample data — backend not connected yet.
        </div>
      )}
      {saved && (
        <div className="sp-success">
          Saved locally — backend sync pending.
        </div>
      )}

      <Card>
        <div className="sp-form">
          <div className="sp-form-row">
            <label htmlFor="p-fullName">Full name</label>
            <input
              id="p-fullName"
              className="sp-input"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              disabled={!editing}
            />
          </div>
          <div className="sp-form-row">
            <label htmlFor="p-email">Email</label>
            <input
              id="p-email"
              className="sp-input"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              disabled={!editing}
            />
          </div>
          <div className="sp-form-row">
            <label htmlFor="p-phone">Phone</label>
            <input
              id="p-phone"
              className="sp-input"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              disabled={!editing}
            />
          </div>
          <div className="sp-form-row">
            <label htmlFor="p-grade">Grade</label>
            <input
              id="p-grade"
              className="sp-input"
              value={form.grade}
              onChange={(e) => setForm({ ...form, grade: e.target.value })}
              disabled={!editing}
            />
          </div>
          <div className="sp-form-row">
            <label htmlFor="p-guardian">Guardian</label>
            <input
              id="p-guardian"
              className="sp-input"
              value={form.guardianName}
              onChange={(e) =>
                setForm({ ...form, guardianName: e.target.value })
              }
              disabled={!editing}
            />
          </div>

          <div className="sp-form-actions">
            {!editing ? (
              <Button size="sm" onClick={() => setEditing(true)}>
                Edit
              </Button>
            ) : (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setForm(data);
                    setEditing(false);
                  }}
                >
                  Cancel
                </Button>
                <Button size="sm" onClick={save}>
                  Save
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
