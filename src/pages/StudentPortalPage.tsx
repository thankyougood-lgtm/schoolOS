import { NavLink, Outlet } from 'react-router-dom';
import { Icon, type IconName } from '../components/ui/Icon';
import { useFetch } from '../lib/api';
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
  { to: 'result', label: 'Result', icon: 'check' },
  { to: 'profile', label: 'Profile', icon: 'users' },
  { to: 'dispute', label: 'Dispute', icon: 'alert' },
];

export default function StudentPortalPage() {
  const { data: profile } = useFetch<StudentProfile>(
    '/api/student/me',
    mockProfile,
  );

  const initials = (profile?.fullName ?? 'Student')
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .join('')
    .slice(0, 2)
    .toUpperCase();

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
          <header className="sp-header">
            <div>
              <h1>Student Portal</h1>
              <p className="sp-subtitle">
                Your exams, results, and profile in one place.
              </p>
            </div>
            <div className="sp-identity" aria-label="Student identity">
              <span className="sp-avatar" aria-hidden="true">
                {initials}
              </span>
              <div>
                <div className="sp-name">{profile?.fullName ?? 'Loading…'}</div>
                <div className="sp-id">{profile?.id ?? ''}</div>
              </div>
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
