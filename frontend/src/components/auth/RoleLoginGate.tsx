import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { loginUser } from '../../lib/api';
import { saveUser } from '../../data/auth';
import { useAuth } from '../../lib/useAuth';

export type GateRole = 'teacher' | 'super-admin' | 'sys-admin';

interface RoleLoginGateProps {
  role: GateRole;
  children: ReactNode;
}

const ROLE_TITLE: Record<GateRole, string> = {
  teacher: 'Teacher',
  'super-admin': 'SuperAdmin',
  'sys-admin': 'SysAdmin',
};

const SIGN_UP_PATH: Record<GateRole, string> = {
  teacher: '/exam-entry/register',
  'super-admin': '/super-admin/register',
  'sys-admin': '/sys-admin/register',
};

export function RoleLoginGate({ role, children }: RoleLoginGateProps) {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const title = ROLE_TITLE[role];

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) { setError('Enter your password.'); return; }

    setSubmitting(true);
    try {
      const existing = await loginUser(email, password);
      if (existing.role !== role) {
        setError(`This account is not a ${title} account.`);
        return;
      }
      saveUser(existing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (user) {
    if (user.role !== role) {
      return (
        <main className="sp-page">
          <div className="container" style={{ maxWidth: 520 }}>
            <div className="card">
              <h1 style={{ margin: '0 0 8px', fontSize: 20 }}>
                {title} access required
              </h1>
              <p style={{ color: 'var(--text-muted)', margin: '0 0 12px' }}>
                You are signed in as <strong>{user.name}</strong> ({user.role}).
                Sign out and sign in with a {title} account.
              </p>
              <Button onClick={() => signOut()}>Sign Out</Button>
            </div>
          </div>
        </main>
      );
    }
    return <>{children}</>;
  }

  return (
    <Modal
      open
      onClose={() => navigate('/')}
      title={`${title} sign in`}
    >
      <form className="lg-form" onSubmit={handleSignIn} noValidate>
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
          Sign in with your account email and password.
        </p>

        <div className="form-field">
          <label htmlFor="rlg-email">Email</label>
          <input
            id="rlg-email"
            type="email"
            className="form-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            autoFocus
            aria-invalid={error ? true : undefined}
          />
        </div>

        <div className="form-field">
          <label htmlFor="rlg-password">Password</label>
          <input
            id="rlg-password"
            type="password"
            className="form-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            aria-invalid={error ? true : undefined}
          />
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}

        <div className="form-actions">
          <Button
            type="button"
            variant="ghost"
            onClick={() => navigate('/')}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign In'}
          </Button>
        </div>

        <div className="lg-admin-shortcut">
          <button
            type="button"
            className="lg-admin-shortcut__btn"
            onClick={() => navigate(SIGN_UP_PATH[role])}
          >
            New {title}? <strong>Register here</strong>
          </button>
        </div>
      </form>
    </Modal>
  );
}
