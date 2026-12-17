import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { PageContainer } from '../components/layout/PageContainer';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Icon, type IconName } from '../components/ui/Icon';
import { useAuth } from '../lib/useAuth';
import './SuperAdminPage.css';

const navItems: { to: string; label: string; icon: IconName }[] = [
  { to: 'release', label: 'Release Exams', icon: 'unlock' },
  { to: 'courses', label: 'Courses', icon: 'book' },
  { to: 'students', label: 'Students', icon: 'users' },
  { to: 'disputes', label: 'Disputes', icon: 'message' },
  { to: 'audit', label: 'Audit Log', icon: 'file-text' },
  { to: 'analysis', label: 'Analysis', icon: 'chart' },
];

export default function SuperAdminPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  function handleSignOut() {
    signOut();
    navigate('/', { replace: true });
  }

  if (user?.role !== 'super-admin') {
    return (
      <PageContainer>
        <Card>
          <h1 style={{ marginTop: 0, fontSize: 20 }}>SuperAdmin access required</h1>
          <p style={{ color: 'var(--text-muted)' }}>
            You are signed in as <strong>{user?.name}</strong>{' '}
            ({user?.role}). Sign out and sign in with a SuperAdmin account.
          </p>
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            Demo SuperAdmin: <code>superadmin@schoolos.edu</code> /{' '}
            <code>123456</code>
          </p>
          <Button onClick={handleSignOut}>Sign Out</Button>
        </Card>
      </PageContainer>
    );
  }

  return (
    <main className="sa-page">
      <div className="sa-layout">
        <aside className="sa-sidebar" aria-label="SuperAdmin sections">
          <nav className="sa-nav">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `sa-nav-btn ${isActive ? 'is-active' : ''}`
                }
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        <section className="sa-main">
          <header className="sa-header">
            <div>
              <h1 className="sa-title">SuperAdmin</h1>
              <p className="sa-subtitle">Signed in as {user?.name}</p>
            </div>
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              Sign Out
            </Button>
          </header>

          <div className="sa-content">
            <Outlet />
          </div>
        </section>
      </div>
    </main>
  );
}
