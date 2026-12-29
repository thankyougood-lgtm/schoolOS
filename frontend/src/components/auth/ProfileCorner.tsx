import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/useAuth';
import { Button } from '../ui/Button';
import './ProfileCorner.css';

export function ProfileCorner() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  if (!user) return null;

  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .join('')
    .slice(0, 2)
    .toUpperCase();

  function handleSignOut() {
    signOut();
    navigate('/', { replace: true });
  }

  return (
    <div className="profile-corner">
      <div className="profile-corner__identity">
        <span className="profile-corner__avatar" aria-hidden="true">
          {initials}
        </span>
        <div>
          <div className="profile-corner__name">
            {user.name}
          </div>
          <div className="profile-corner__email">{user.email}</div>
        </div>
      </div>
      <Button variant="outline" size="sm" onClick={handleSignOut}>
        Sign Out
      </Button>
    </div>
  );
}
