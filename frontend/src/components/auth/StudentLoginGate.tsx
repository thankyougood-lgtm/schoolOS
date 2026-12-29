import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { loginStudentWithId } from '../../lib/api';
import { saveUser } from '../../data/auth';
import { useAuth } from '../../lib/useAuth';

export function StudentLoginGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [name, setName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) { setError('Enter your full name.'); return; }
    if (studentId.trim().length < 3) { setError('Enter your Student ID.'); return; }
    setSubmitting(true);
    try {
      const existing = await loginStudentWithId(name, studentId);
      saveUser(existing);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'NO_ACCOUNT') {
        setError('No account matches that name and Student ID. If you are new, register first.');
      } else if (code === 'PENDING_APPROVAL') {
        setError('Your account is still pending approval. Please try again later.');
      } else if (code === 'ACCOUNT_DISABLED') {
        setError('This account is disabled — contact your school office.');
      } else {
        setError('Could not sign in. Try again.');
      }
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
          Enter the <strong>name</strong> and <strong>Student ID</strong> given
          to you by your school.
        </p>

        <div className="form-field">
          <label htmlFor="lg-s-name">Full name</label>
          <input
            id="lg-s-name"
            type="text"
            className="form-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Abebe K."
            autoComplete="name"
            autoFocus
            aria-invalid={error ? true : undefined}
          />
        </div>

        <div className="form-field">
          <label htmlFor="lg-s-id">Student ID</label>
          <input
            id="lg-s-id"
            type="text"
            className="form-input"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            placeholder="e.g. STU-1001"
            autoComplete="off"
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
             you are New student? <strong>pleasRegister here</strong>
          </button>
        </div>

        <div className="form-hint">
          Demo students · <code>Abebe K.</code> / <code>STU-1001</code> ·{' '}
          <code>Hana T.</code> / <code>STU-1002</code>
        </div>
      </form>
    </Modal>
  );
}
