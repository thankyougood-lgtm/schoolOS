import { useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { apiJson, type ApiUser } from '../../lib/authApi';

export default function ProfileSection() {
  const [profile, setProfile] = useState<ApiUser | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        setProfile(await apiJson<ApiUser>('/auth/me'));
      } catch {
        setError('Could not load your profile from the server.');
      }
    })();
  }, []);

  if (error) return <div className="sp-error" role="alert">{error}</div>;
  if (!profile) return <div className="sp-loading">Loading profile…</div>;

  const rows: [string, string][] = [
    ['Full name', profile.full_name ?? ''],
    ['Email', profile.email],
    ['Phone', profile.phone ?? ''],
    ['Date of birth', profile.date_of_birth ?? ''],
    ['Grade', profile.grade ?? ''],
    ['Section', profile.section ? `Section ${profile.section}` : ''],
    ['Guardian name', profile.guardian_name ?? ''],
    ['Guardian phone', profile.guardian_phone ?? ''],
  ];
  if (profile.role === 'teacher') {
    rows.push(['Father name', profile.father_name ?? '']);
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Profile</h2>
      </div>

      <Card>
        <div className="sp-form">
          {rows.map(([label, value]) => (
            <div className="sp-form-row" key={label}>
              <label htmlFor={`p-${label}`}>{label}</label>
              <input
                id={`p-${label}`}
                className="sp-input"
                value={value || '—'}
                disabled
              />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
