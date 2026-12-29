import { Card } from '../../components/ui/Card';
import { useAuth } from '../../lib/useAuth';

export default function ProfileSection() {
  const { user } = useAuth();

  if (!user) {
    return <div className="sp-loading">Loading profile…</div>;
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Profile</h2>
      </div>

      <Card>
        <div className="sp-form">
          <div className="sp-form-row">
            <label htmlFor="p-fullName">Full name</label>
            <input
              id="p-fullName"
              className="sp-input"
              value={user.name}
              disabled
            />
          </div>
          <div className="sp-form-row">
            <label htmlFor="p-email">Email</label>
            <input
              id="p-email"
              className="sp-input"
              value={user.email}
              disabled
            />
          </div>
          <div className="sp-form-row">
            <label htmlFor="p-phone">Phone</label>
            <input
              id="p-phone"
              className="sp-input"
              value={user.phone}
              disabled
            />
          </div>
        </div>
      </Card>
    </div>
  );
}
