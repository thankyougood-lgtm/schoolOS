import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import {
  loginUser,
  lookupOAuthAccount,
  verifyAdminIdForOAuth,
  registerOAuthAccount,
  loginByAdminId,
} from '../../lib/api';
import {
  saveUser,
  DEMO_LOGIN_ACCOUNTS,
  DEMO_PASSWORD,
  isPrivileged,
  type User,
  type Role,
  type AuthProvider,
} from '../../data/auth';
import { useAuth } from '../../lib/useAuth';
import { OAuthButtons } from './OAuthButtons';

type LoginMode =
  | { kind: 'password' }
  | { kind: 'oauth-email'; provider: 'google' | 'apple' }
  | { kind: 'oauth-admin-id'; provider: 'google' | 'apple'; user: User }
  | { kind: 'oauth-register'; provider: 'google' | 'apple'; email: string }
  | { kind: 'admin-id' };

const PROVIDER_LABEL: Record<'google' | 'apple', string> = {
  google: 'Google',
  apple: 'Apple',
};

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: 'student', label: 'Student' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'super-admin', label: 'SuperAdmin' },
  { value: 'sys-admin', label: 'SysAdmin' },
];

function modalTitle(mode: LoginMode): string {
  switch (mode.kind) {
    case 'password':
      return 'Sign in';
    case 'oauth-email':
      return `Continue with ${PROVIDER_LABEL[mode.provider]}`;
    case 'oauth-admin-id':
      return 'Enter your Admin ID';
    case 'oauth-register':
      return `Create your account`;
    case 'admin-id':
      return 'Sign in with Admin ID';
  }
}

export function LoginGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [mode, setMode] = useState<LoginMode>({ kind: 'password' });

  // Password form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // OAuth flow
  const [oauthEmail, setOauthEmail] = useState('');
  const [adminId, setAdminId] = useState('');
  const [regName, setRegName] = useState('');
  const [regRole, setRegRole] = useState<Role>('teacher');
  const [regAdminId, setRegAdminId] = useState('');

  // Admin ID direct login
  const [aiName, setAiName] = useState('');
  const [aiId, setAiId] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function resetAll() {
    setMode({ kind: 'password' });
    setEmail('');
    setPassword('');
    setOauthEmail('');
    setAdminId('');
    setRegName('');
    setRegRole('teacher');
    setRegAdminId('');
    setAiName('');
    setAiId('');
    setError(null);
    setSubmitting(false);
  }

  function handleCancel() {
    resetAll();
    navigate('/');
  }

  async function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const u = await loginUser(email, password);
      saveUser(u);
      resetAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOAuthEmail(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode.kind !== 'oauth-email') return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(oauthEmail.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await lookupOAuthAccount(oauthEmail);
      if (result.status === 'disabled') {
        setError('This account is not active. Contact an administrator.');
        return;
      }
      if (result.status === 'found_student' && result.user) {
        saveUser({ ...result.user, authProvider: mode.provider });
        resetAll();
        return;
      }
      if (result.status === 'found_privileged' && result.user) {
        if (!result.user.adminId) {
          setError('This account has no Admin ID configured. Use password login instead.');
          return;
        }
        setMode({ kind: 'oauth-admin-id', provider: mode.provider, user: result.user });
        setAdminId('');
        return;
      }
      setMode({ kind: 'oauth-register', provider: mode.provider, email: oauthEmail.trim() });
      setRegName('');
      setRegRole('teacher');
      setRegAdminId('');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminIdSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode.kind !== 'oauth-admin-id') return;
    if (adminId.trim().length < 4) {
      setError('Admin ID must be at least 4 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const verified = await verifyAdminIdForOAuth(mode.user.id, adminId);
      if (!verified) {
        setError('Incorrect Admin ID. Try again.');
        return;
      }
      saveUser({ ...verified, authProvider: mode.provider });
      resetAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode.kind !== 'oauth-register') return;
    if (regName.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (isPrivileged(regRole) && regAdminId.trim().length < 4) {
      setError('Admin ID is required for this role (min 4 characters).');
      return;
    }
    setSubmitting(true);
    try {
      const created = await registerOAuthAccount({
        email: mode.email,
        name: regName,
        role: regRole,
        adminId: isPrivileged(regRole) ? regAdminId : undefined,
        provider: mode.provider as AuthProvider,
      });
      saveUser(created);
      resetAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminIdLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (aiName.trim().length < 2) {
      setError('Enter your name.');
      return;
    }
    if (aiId.trim().length < 4) {
      setError('Enter your Admin ID (min 4 characters).');
      return;
    }
    setSubmitting(true);
    try {
      const u = await loginByAdminId(aiName, aiId);
      saveUser(u);
      resetAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  function backToPassword() {
    setMode({ kind: 'password' });
    setError(null);
    setAdminId('');
    setRegName('');
    setRegAdminId('');
    setAiName('');
    setAiId('');
  }

  function backToEmail() {
    if (mode.kind === 'oauth-admin-id' || mode.kind === 'oauth-register') {
      setMode({ kind: 'oauth-email', provider: mode.provider });
      setError(null);
      setOauthEmail('');
    }
  }

  if (user) return <>{children}</>;

  return (
    <Modal open onClose={handleCancel} title={modalTitle(mode)}>
      {/* --- Password mode --- */}
      {mode.kind === 'password' && (
        <>
          <form className="lg-form" onSubmit={handlePasswordSubmit} noValidate>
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
              <Button type="button" variant="ghost" onClick={handleCancel} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Signing in…' : 'Sign In'}
              </Button>
            </div>
          </form>

          <OAuthButtons
            disabled={submitting}
            onGoogle={() => {
              setMode({ kind: 'oauth-email', provider: 'google' });
              setOauthEmail('');
              setError(null);
            }}
            onApple={() => {
              setMode({ kind: 'oauth-email', provider: 'apple' });
              setOauthEmail('');
              setError(null);
            }}
          />

          <div className="lg-admin-shortcut">
            <button
              type="button"
              className="lg-admin-shortcut__btn"
              onClick={() => {
                setMode({ kind: 'admin-id' });
                setAiName('');
                setAiId('');
                setError(null);
              }}
            >
              Already verified? <strong>Sign in with Admin ID</strong>
            </button>
          </div>

          <div className="form-hint">
            Demo accounts · password <code>{DEMO_PASSWORD}</code>
            <div className="form-hint__list">
              {DEMO_LOGIN_ACCOUNTS.map((u) => (
                <div key={u.id}>
                  <code>{u.email}</code> — {u.name} ({u.role})
                  {u.adminId ? ` · admin ${u.adminId}` : ''}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* --- OAuth step 1: enter email --- */}
      {mode.kind === 'oauth-email' && (
        <form className="lg-form" onSubmit={handleOAuthEmail} noValidate>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
            Enter your {PROVIDER_LABEL[mode.provider]} email.
            <br />
            <span style={{ fontSize: 12 }}>
              In a real app, {PROVIDER_LABEL[mode.provider]} would verify this for you.
            </span>
          </p>
          <div className="form-field">
            <label htmlFor="lg-oauth-email">
              {PROVIDER_LABEL[mode.provider]} email
            </label>
            <input
              id="lg-oauth-email"
              type="email"
              className="form-input"
              value={oauthEmail}
              onChange={(e) => setOauthEmail(e.target.value)}
              placeholder="you@gmail.com"
              autoComplete="email"
              autoFocus
              aria-invalid={error ? true : undefined}
            />
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="form-actions">
            <Button type="button" variant="ghost" onClick={backToPassword} disabled={submitting}>
              Back
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Checking…' : 'Continue'}
            </Button>
          </div>
        </form>
      )}

      {/* --- OAuth step 2a: Admin ID for existing privileged user --- */}
      {mode.kind === 'oauth-admin-id' && (
        <form className="lg-form" onSubmit={handleAdminIdSubmit} noValidate>
          <div className="lg-welcome">
            <span className="lg-welcome__avatar">
              {mode.user.name.split(' ').map((p) => p[0]).filter(Boolean).join('').slice(0, 2).toUpperCase()}
            </span>
            <div>
              <div style={{ fontWeight: 700 }}>{mode.user.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {mode.user.email} · {mode.user.role}
              </div>
            </div>
          </div>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
            <strong>{PROVIDER_LABEL[mode.provider]}</strong> verified your email.
            Enter your <strong>Admin ID</strong> to continue.
          </p>
          <div className="form-field">
            <label htmlFor="lg-admin-id">Admin ID</label>
            <input
              id="lg-admin-id"
              type="text"
              className="form-input"
              value={adminId}
              onChange={(e) => setAdminId(e.target.value)}
              placeholder="e.g. 100001"
              autoComplete="off"
              autoFocus
              aria-invalid={error ? true : undefined}
            />
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="form-actions">
            <Button type="button" variant="ghost" onClick={backToEmail} disabled={submitting}>
              Back
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Verifying…' : 'Sign In'}
            </Button>
          </div>
        </form>
      )}

      {/* --- OAuth step 2b: register new account --- */}
      {mode.kind === 'oauth-register' && (
        <form className="lg-form" onSubmit={handleRegisterSubmit} noValidate>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
            <strong>{PROVIDER_LABEL[mode.provider]}</strong> verified{' '}
            <code>{mode.email}</code>. Create your account below.
          </p>
          <div className="form-field">
            <label htmlFor="lg-reg-name">Full name</label>
            <input
              id="lg-reg-name"
              type="text"
              className="form-input"
              value={regName}
              onChange={(e) => setRegName(e.target.value)}
              autoComplete="name"
              autoFocus
            />
          </div>
          <div className="form-field">
            <label htmlFor="lg-reg-role">Role</label>
            <select
              id="lg-reg-role"
              className="form-input"
              value={regRole}
              onChange={(e) => setRegRole(e.target.value as Role)}
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </div>
          {isPrivileged(regRole) && (
            <div className="form-field">
              <label htmlFor="lg-reg-adminid">
                Admin ID <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                  (given by your admin — you’ll use this + your name to sign in later)
                </span>
              </label>
              <input
                id="lg-reg-adminid"
                type="text"
                className="form-input"
                value={regAdminId}
                onChange={(e) => setRegAdminId(e.target.value)}
                placeholder="e.g. 100001"
                autoComplete="off"
              />
            </div>
          )}
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="form-actions">
            <Button type="button" variant="ghost" onClick={backToEmail} disabled={submitting}>
              Back
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Creating…' : 'Create Account'}
            </Button>
          </div>
        </form>
      )}

      {/* --- Direct Admin ID login (returning user) --- */}
      {mode.kind === 'admin-id' && (
        <form className="lg-form" onSubmit={handleAdminIdLogin} noValidate>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
            Use the <strong>name</strong> and <strong>Admin ID</strong> given
            to you by your administrator. No Google/Apple account needed on
            return visits.
          </p>
          <div className="form-field">
            <label htmlFor="lg-ai-name">Full name</label>
            <input
              id="lg-ai-name"
              type="text"
              className="form-input"
              value={aiName}
              onChange={(e) => setAiName(e.target.value)}
              placeholder="e.g. Alem Tesfaye"
              autoComplete="name"
              autoFocus
            />
          </div>
          <div className="form-field">
            <label htmlFor="lg-ai-id">Admin ID</label>
            <input
              id="lg-ai-id"
              type="text"
              className="form-input"
              value={aiId}
              onChange={(e) => setAiId(e.target.value)}
              placeholder="e.g. 100001"
              autoComplete="off"
            />
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="form-actions">
            <Button type="button" variant="ghost" onClick={backToPassword} disabled={submitting}>
              Back
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign In'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
