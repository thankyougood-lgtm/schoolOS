import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import {
  loginTeacherWithId,
  loginSuperAdminWithId,
  loginSysAdminWithId,
} from '../../lib/api';
import { saveUser, type User } from '../../data/auth';
import { useAuth } from '../../lib/useAuth';

export type GateRole = 'teacher' | 'super-admin' | 'sys-admin';

interface RoleLoginGateProps {
  role: GateRole;
  idLabel: string;
  idPlaceholder: string;
  registerPath: string;
  registerLabel: string;
  children: ReactNode;
}

const ROLE_META: Record<GateRole, {
  title: string;
  demo: { name: string; id: string }[];
  login: (name: string, id: string) => Promise<User>;
}> = {
  teacher: {
    title: 'Teacher',
    demo: [
      { name: 'Mr. Tesfaye', id: '100001' },
      { name: 'Ms. Hana', id: '100002' },
      { name: 'Mr. Girma', id: '100003' },
    ],
    login: loginTeacherWithId,
  },
  'super-admin': {
    title: 'SuperAdmin',
    demo: [{ name: 'Selam Bekele', id: '200001' }],
    login: loginSuperAdminWithId,
  },
  'sys-admin': {
    title: 'SysAdmin',
    demo: [{ name: 'Dawit Tadesse', id: '300001' }],
    login: loginSysAdminWithId,
  },
};

export function RoleLoginGate({
  role,
  idLabel,
  idPlaceholder,
  registerPath,
  registerLabel,
  children,
}: RoleLoginGateProps) {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const meta = ROLE_META[role];

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) { setError('Enter your full name.'); return; }
    if (id.trim().length < 4) { setError(`Enter your ${idLabel}.`); return; }

    setSubmitting(true);
    try {
      const existing = await meta.login(name, id);
      saveUser(existing);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'NO_ACCOUNT') {
        setError(
          `No account matches that name and ${idLabel}. If you are new, register first — or your account may still be pending approval.`,
        );
      } else if (code === 'PENDING_APPROVAL') {
        setError('Your account is pending approval. Please try again once it is approved.');
      } else if (code === 'ACCOUNT_DISABLED') {
        setError('This account is disabled — contact SysAdmin.');
      } else {
        setError('Could not sign in. Try again.');
      }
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
                {meta.title} access required
              </h1>
              <p style={{ color: 'var(--text-muted)', margin: '0 0 12px' }}>
                You are signed in as <strong>{user.name}</strong> ({user.role}).
                Sign out and sign in with a {meta.title} account.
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
      title={`${meta.title} sign in`}
    >
      <form className="lg-form" onSubmit={handleSignIn} noValidate>
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
          Enter the <strong>name</strong> and <strong>{idLabel}</strong> given
          to you by your SysAdmin.
        </p>

        <div className="form-field">
          <label htmlFor="rlg-name">Full name</label>
          <input
            id="rlg-name"
            type="text"
            className="form-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            autoFocus
            aria-invalid={error ? true : undefined}
          />
        </div>

        <div className="form-field">
          <label htmlFor="rlg-id">{idLabel}</label>
          <input
            id="rlg-id"
            type="text"
            className="form-input"
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder={idPlaceholder}
            autoComplete="off"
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
            onClick={() => navigate(registerPath)}
          >
            {registerLabel}
          </button>
        </div>

        <div className="form-hint">
          Demo {meta.title} accounts
          <div className="form-hint__list">
            {meta.demo.map((d) => (
              <div key={d.id}>
                <code>{d.name}</code> / <code>{d.id}</code>
              </div>
            ))}
          </div>
        </div>
      </form>
    </Modal>
  );
}
