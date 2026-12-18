import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { PageContainer } from '../components/layout/PageContainer';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Icon, type IconName } from '../components/ui/Icon';
import { useAuth } from '../lib/useAuth';
import './SysAdminPage.css';

const navItems: { to: string; label: string; icon: IconName }[] = [
  { to: 'users', label: 'Users', icon: 'users' },
  { to: 'approvals', label: 'Approvals', icon: 'check' },
  { to: 'classes', label: 'Classes & Courses', icon: 'book' },
  { to: 'groups', label: 'User Groups', icon: 'list' },
  { to: 'platform-pin', label: 'Platform PIN', icon: 'unlock' },
  { to: 'audit', label: 'Audit Log', icon: 'file-text' },
];

export default function SysAdminPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  function handleSignOut() {
    signOut();
    navigate('/', { replace: true });
  }

  if (user?.role !== 'sys-admin') {
    return (
      <PageContainer>
        <Card>
          <h1 style={{ marginTop: 0, fontSize: 20 }}>SysAdmin access required</h1>
          <p style={{ color: 'var(--text-muted)' }}>
            You are signed in as <strong>{user?.name}</strong> ({user?.role}).
            Sign out and sign in with a SysAdmin account.
          </p>
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            Demo SysAdmin: <code>sysadmin@schoolos.edu</code> /{' '}
            <code>123456</code>
          </p>
          <Button onClick={handleSignOut}>Sign Out</Button>
        </Card>
      </PageContainer>
    );
  }

  return (
    <main className="sys-page">
      <div className="sys-layout">
        <aside className="sys-sidebar" aria-label="SysAdmin sections">
          <nav className="sys-nav">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `sys-nav-btn ${isActive ? 'is-active' : ''}`
                }
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        <section className="sys-main">
          <header className="sys-header">
            <div>
              <h1 className="sys-title">SysAdmin</h1>
              <p className="sys-subtitle">
                Signed in as {user?.name} · Auth &amp; platform only — no exam content access
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              Sign Out
            </Button>
          </header>

          <div className="sys-content">
            <Outlet />
          </div>
        </section>
      </div>
    </main>
  );
}
