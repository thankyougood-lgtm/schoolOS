import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { loginUser } from '../../lib/api';
import { saveUser } from '../../data/auth';
import { useAuth } from '../../lib/useAuth';

export function LoginGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 1) {
      setError('Enter your password.');
      return;
    }
    setSubmitting(true);
    try {
      const u = await loginUser(email, password);
      saveUser(u);
      setEmail('');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  }

  if (user) return <>{children}</>;

  return (
    <Modal open onClose={() => navigate('/')} title="Sign in">
      <form className="lg-form" onSubmit={handleSubmit} noValidate>
        <div className="form-field">
          <label htmlFor="lg-email">Email</label>
          <input
            id="lg-email"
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
          <label htmlFor="lg-password">Password</label>
          <input
            id="lg-password"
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
          <Button type="button" variant="ghost" onClick={() => navigate('/')} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign In'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
