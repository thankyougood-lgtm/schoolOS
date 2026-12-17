import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { useAuth } from '../lib/useAuth';
import './ExamEntryPage.css';

const navItems = [
  { to: 'create', label: 'Create New Exam', icon: 'plus' as const },
  { to: 'bank', label: 'Exam Bank', icon: 'list' as const },
  { to: 'result', label: 'Student Results', icon: 'chart' as const },
];

export default function ExamEntryPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  function handleSignOut() {
    signOut();
    navigate('/', { replace: true });
  }

  return (
    <main className="ee-page">
      <div className="ee-layout">
        <aside className="ee-sidebar" aria-label="Exam entry sections">
          <nav className="ee-nav">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `ee-nav-btn ${isActive ? 'is-active' : ''}`
                }
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        <section className="ee-main">
          <header className="ee-header">
            <div>
              <h1 className="ee-title">Exam Entry</h1>
              <p className="ee-subtitle">
                Signed in as {user?.name ?? 'Teacher'}
                {user?.subject ? ` — ${user.subject}` : ''}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              Sign Out
            </Button>
          </header>

          <div className="ee-content">
            <Outlet />
          </div>
        </section>
      </div>
    </main>
  );
}
