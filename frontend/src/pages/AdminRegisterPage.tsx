import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { registerUser } from '../lib/api';
import './StudentRegisterPage.css';

type AdminRole = 'super-admin' | 'sys-admin';

const COPY: Record<AdminRole, {
  path: string;
  title: string;
  sub: string;
  verifier: string;
  doneTitle: string;
  activeTitle: string;
  activeText: string;
}> = {
  'super-admin': {
    path: '/super-admin',
    title: 'SuperAdmin Registration',
    sub: 'Fill in your details. An existing SysAdmin verifies your account before you can sign in.',
    verifier: 'a SysAdmin',
    doneTitle: 'SuperAdmin registration submitted',
    activeTitle: 'SuperAdmin account is active',
    activeText: 'Your account is active now. Sign in with your email and password.',
  },
  'sys-admin': {
    path: '/sys-admin',
    title: 'SysAdmin Registration',
    sub: 'Fill in your details. The first SysAdmin is active at once. Later SysAdmins are verified by an existing SysAdmin.',
    verifier: 'an existing SysAdmin',
    doneTitle: 'SysAdmin registration submitted',
    activeTitle: 'SysAdmin account is active',
    activeText:
      'No other SysAdmin exists yet, so your account is active now. Later SysAdmins and SuperAdmins wait for your approval.',
  },
};

interface FormData {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  terms: boolean;
}

type Errors = Partial<Record<keyof FormData, string>>;

function validate(form: FormData): Errors {
  const e: Errors = {};
  if (form.fullName.trim().length < 2) e.fullName = 'Enter at least 2 characters.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
  if (!/^[+\d][\d\s-]{6,}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number.';
  if (form.password.length < 8) e.password = 'Password must be at least 8 characters.';
  if (form.confirmPassword !== form.password) e.confirmPassword = 'Passwords do not match.';
  if (!form.terms) e.terms = 'You must accept the terms.';
  return e;
}

export default function AdminRegisterPage({ role }: { role: AdminRole }) {
  const navigate = useNavigate();
  const copy = COPY[role];
  const [form, setForm] = useState<FormData>({
    fullName: '', email: '', phone: '', password: '', confirmPassword: '', terms: false,
  });
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<'active' | 'pending' | null>(null);

  function update<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errs = validate(form);
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    setSubmitError(null);
    setSubmitting(true);
    try {
      const user = await registerUser({
        email: form.email.trim(),
        password: form.password,
        role,
        fullName: form.fullName,
        phone: form.phone,
      });
      setResult(user.accountStatus === 'active' ? 'active' : 'pending');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    const active = result === 'active';
    return (
      <main className="sr-page">
        <Card className="sr-done">
          <div className="sr-done__badge">{active ? 'Account active' : 'Pending approval'}</div>
          <h1 className="sr-done__title">
            {active ? copy.activeTitle : copy.doneTitle}
          </h1>
          <p className="sr-done__text">
            {active
              ? copy.activeText
              : `Your account is waiting for ${copy.verifier} to verify it. Once verified, sign in with your email and password.`}
          </p>
          <div className="sr-done__actions">
            <Button onClick={() => navigate(copy.path, { replace: true })}>
              Back to sign in
            </Button>
          </div>
        </Card>
      </main>
    );
  }

  return (
    <main className="sr-page">
      <Card className="sr-card">
        <div className="sr-head">
          <div>
            <h1 className="sr-title">{copy.title}</h1>
            <p className="sr-sub">{copy.sub}</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => navigate(copy.path)}>
            Back to sign in
          </Button>
        </div>

        <form className="reg-pro__form" onSubmit={handleSubmit} noValidate>
          <div className="reg-pro__grid">
            <div className="reg-pro__field">
              <input className="form-input reg-pro__input" placeholder="Full name"
                value={form.fullName} onChange={(e) => update('fullName', e.target.value)}
                aria-label="Full name" autoComplete="name" />
              {errors.fullName && <span className="form-error">{errors.fullName}</span>}
            </div>
            <div className="reg-pro__field">
              <input type="email" className="form-input reg-pro__input" placeholder="Email address"
                value={form.email} onChange={(e) => update('email', e.target.value)}
                aria-label="Email" autoComplete="email" />
              {errors.email && <span className="form-error">{errors.email}</span>}
            </div>
            <div className="reg-pro__field">
              <input type="tel" className="form-input reg-pro__input" placeholder="Phone number"
                value={form.phone} onChange={(e) => update('phone', e.target.value)}
                aria-label="Phone" autoComplete="tel" />
              {errors.phone && <span className="form-error">{errors.phone}</span>}
            </div>
          </div>

          <div className="reg-pro__grid">
            <div className="reg-pro__field">
              <input type="password" className="form-input reg-pro__input" placeholder="Password (min 8 characters)"
                value={form.password} onChange={(e) => update('password', e.target.value)}
                aria-label="Password" autoComplete="new-password" />
              {errors.password && <span className="form-error">{errors.password}</span>}
            </div>
            <div className="reg-pro__field">
              <input type="password" className="form-input reg-pro__input" placeholder="Confirm password"
                value={form.confirmPassword} onChange={(e) => update('confirmPassword', e.target.value)}
                aria-label="Confirm password" autoComplete="new-password" />
              {errors.confirmPassword && <span className="form-error">{errors.confirmPassword}</span>}
            </div>
          </div>

          <div className="reg-pro__footer">
            <label className={`reg-pro__terms ${errors.terms ? 'is-error' : ''}`}>
              <input type="checkbox" checked={form.terms}
                onChange={(e) => update('terms', e.target.checked)}
                aria-label="Accept terms" />
              <span>I accept the registration terms</span>
            </label>
            <div className="reg-pro__actions">
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit Registration'}
              </Button>
            </div>
          </div>
          {errors.terms && <span className="form-error">{errors.terms}</span>}
          {submitError && <span className="form-error">{submitError}</span>}
        </form>
      </Card>
    </main>
  );
}
