import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registerUser } from '../lib/api';
import type { Role } from '../data/auth';
import { Icon } from '../components/ui/Icon';
import './AuthPage.css';

interface FormData {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  role: Role | '';
}

type Errors = Partial<Record<keyof FormData, string>>;

// The order here is the order the dropdown shows.
const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: 'student', label: 'Student' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'super-admin', label: 'SuperAdmin' },
  { value: 'sys-admin', label: 'SysAdmin' },
];

const PENDING_NOTE: Record<Role, string> = {
  student: 'Your student account is active now.',
  teacher: 'A SuperAdmin must approve your teacher account before you can sign in.',
  'super-admin': 'A SysAdmin must verify your SuperAdmin account before you can sign in.',
  'sys-admin': 'An existing SysAdmin must verify your account before you can sign in.',
};

function validate(form: FormData): Errors {
  const e: Errors = {};
  if (form.fullName.trim().length < 2) e.fullName = 'Enter at least 2 characters.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
  if (!/^[+\d][\d\s-]{6,}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number.';
  if (form.password.length < 8) e.password = 'Password must be at least 8 characters.';
  if (!form.role) e.role = 'Select your role.';
  return e;
}

export default function SignUpPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState<FormData>({
    fullName: '', email: '', phone: '', password: '', role: '',
  });
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<{ role: Role; active: boolean } | null>(null);

  function update<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errs = validate(form);
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    if (!form.role) return;

    setSubmitError(null);
    setSubmitting(true);
    try {
      const user = await registerUser({
        email: form.email,
        password: form.password,
        role: form.role,
        fullName: form.fullName,
        phone: form.phone,
      });
      setCreated({ role: form.role, active: user.accountStatus === 'active' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not create the account.');
    } finally {
      setSubmitting(false);
    }
  }

  if (created) {
    return (
      <main className="auth-page">
        <div className="auth-card">
          <span className="auth-badge">
            {created.active ? 'Account active' : 'Pending approval'}
          </span>
          <h1 className="auth-title">Account created</h1>
          <p className="auth-text">
            {created.role === 'sys-admin' && created.active
              ? 'You are the first SysAdmin, so your account is active now.'
              : PENDING_NOTE[created.role]}
          </p>
          <div className="auth-actions">
            <button type="button" className="auth-submit" onClick={() => navigate('/login')}>
              Continue to sign in
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <h1 className="auth-title">Create your account</h1>
        <p className="auth-text">
          Fill in your details and choose your role.
        </p>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="su-name">Full name</label>
            <input
              id="su-name"
              className="form-input"
              value={form.fullName}
              onChange={(e) => update('fullName', e.target.value)}
              autoComplete="name"
              aria-invalid={errors.fullName ? true : undefined}
            />
            {errors.fullName && <span className="form-error">{errors.fullName}</span>}
          </div>

          <div className="auth-field">
            <label htmlFor="su-email">Email</label>
            <input
              id="su-email"
              type="email"
              className="form-input"
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
              autoComplete="email"
              aria-invalid={errors.email ? true : undefined}
            />
            {errors.email && <span className="form-error">{errors.email}</span>}
          </div>

          <div className="auth-field">
            <label htmlFor="su-phone">Phone number</label>
            <input
              id="su-phone"
              type="tel"
              className="form-input"
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              autoComplete="tel"
              aria-invalid={errors.phone ? true : undefined}
            />
            {errors.phone && <span className="form-error">{errors.phone}</span>}
          </div>

          <div className="auth-field">
            <label htmlFor="su-password">Password</label>
            <input
              id="su-password"
              type="password"
              className="form-input"
              value={form.password}
              onChange={(e) => update('password', e.target.value)}
              autoComplete="new-password"
              aria-describedby="su-password-hint"
              aria-invalid={errors.password ? true : undefined}
            />
            <span id="su-password-hint" className="auth-hint">At least 8 characters.</span>
            {errors.password && <span className="form-error">{errors.password}</span>}
          </div>

          <div className="auth-field">
            <label htmlFor="su-role">Role</label>
            <div className="auth-select">
              <select
                id="su-role"
                className="form-input auth-select__control"
                value={form.role}
                onChange={(e) => update('role', e.target.value as Role)}
                required
                aria-invalid={errors.role ? true : undefined}
                data-empty={form.role === '' ? 'true' : undefined}
              >
                <option value="" disabled>Select your role</option>
                {ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <span className="auth-select__icon" aria-hidden="true">
                <Icon name="chevron-down" size={16} />
              </span>
            </div>
            {errors.role && <span className="form-error">{errors.role}</span>}
          </div>

          {submitError && <div className="form-error" role="alert">{submitError}</div>}

          <button type="submit" className="auth-submit" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Sign Up'}
          </button>
        </form>

        <p className="auth-footer">
          Already registered? <Link to="/login">Sign in</Link>.
        </p>
      </div>
    </main>
  );
}
