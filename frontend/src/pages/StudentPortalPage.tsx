import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { useFetch } from '../lib/api';
import { useAuth } from '../lib/useAuth';
import { mockProfile, type StudentProfile } from '../data/studentPortal';
import './StudentPortalPage.css';

interface SectionNav {
  to: string;
  label: string;
  icon: IconName;
}

const sections: SectionNav[] = [
  { to: 'registration', label: 'Registration', icon: 'book' },
  { to: 'online-exam', label: 'Online Exam', icon: 'pencil' },
  { to: 'exam-bank', label: 'Exam Bank', icon: 'list' },
  { to: 'result', label: 'Result', icon: 'check' },
  { to: 'profile', label: 'Profile', icon: 'users' },
  { to: 'dispute', label: 'Dispute', icon: 'alert' },
];

export default function StudentPortalPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { data: profile } = useFetch<StudentProfile>(
    '/api/student/me',
    mockProfile,
  );

  const displayName = profile?.fullName ?? user?.name ?? 'Student';
  const initials = displayName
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
    <main className="sp-page">
      <div className="sp-layout">
        <aside className="sp-sidebar" aria-label="Student portal sections">
          <nav className="sp-nav">
            {sections.map((s) => (
              <NavLink
                key={s.to}
                to={s.to}
                className={({ isActive }) =>
                  `sp-nav-btn ${isActive ? 'is-active' : ''}`
                }
              >
                <Icon name={s.icon} />
                <span>{s.label}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        <section className="sp-main">
          <header className="sp-header sp-header--compact">
            <h1>Student Portal</h1>

            <div className="sp-header-right">
              <div className="sp-identity" aria-label="Student identity">
                <span className="sp-avatar" aria-hidden="true">
                  {initials}
                </span>
                <div>
                  <div className="sp-name">{displayName}</div>
                  <div className="sp-id">{profile?.id ?? user?.id ?? ''}</div>
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={handleSignOut}>
                Sign Out
              </Button>
            </div>
          </header>

          <div className="sp-content">
            <Outlet />
          </div>
        </section>
      </div>
    </main>
  );
}
