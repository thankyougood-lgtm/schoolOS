import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { loginUser } from '../../lib/api';
import { saveUser } from '../../data/auth';
import { useAuth } from '../../lib/useAuth';

export function StudentLoginGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
      if (existing.role !== 'student') {
        setError('This account is not a student account.');
        return;
      }
      saveUser(existing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleCancel() { navigate('/'); }

  if (user) return <>{children}</>;

  return (
    <Modal open onClose={handleCancel} title="Student sign in">
      <form className="lg-form" onSubmit={handleSignIn} noValidate>
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
          Sign in with the <strong>email</strong> and <strong>password</strong> you
          used to register.
        </p>

        <div className="form-field">
          <label htmlFor="lg-s-email">Email</label>
          <input
            id="lg-s-email"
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
          <label htmlFor="lg-s-password">Password</label>
          <input
            id="lg-s-password"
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
          <Button type="button" variant="ghost" onClick={handleCancel} disabled={submitting}>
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
            onClick={() => { navigate('/student-register'); }}
          >
            New student? <strong>Register here</strong>
          </button>
        </div>
      </form>
    </Modal>
  );
}
