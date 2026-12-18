import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import {
  addRequest,
  newRequestId,
  loadRequests,
} from '../data/registrationRequests';
import { findUserByEmailOrPhone, normalizeEmail } from '../data/auth';
import './StudentRegisterPage.css';

interface FormData {
  fullName: string;
  email: string;
  phone: string;
  terms: boolean;
}

type Errors = Partial<Record<keyof FormData, string>>;

function validate(form: FormData): Errors {
  const e: Errors = {};
  if (form.fullName.trim().length < 2) e.fullName = 'Enter at least 2 characters.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
  if (!/^[+\d][\d\s-]{6,}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number.';
  if (!form.terms) e.terms = 'You must accept the terms.';
  return e;
}

export default function SysAdminRegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState<FormData>({
    fullName: '', email: '', phone: '', terms: false,
  });
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  function update<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errs = validate(form);
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    const dup = findUserByEmailOrPhone(form.email, form.phone);
    if (dup.byEmail) { setErrors({ email: `Email already used by ${dup.byEmail.name}.` }); return; }
    if (dup.byPhone) { setErrors({ phone: `Phone already used by ${dup.byPhone.name}.` }); return; }

    const reqs = loadRequests();
    if (reqs.some((r) => r.status === 'pending' && r.kind === 'sys-admin' &&
                        normalizeEmail(r.email) === normalizeEmail(form.email))) {
      setErrors({ email: 'A SysAdmin registration with that email is already pending.' });
      return;
    }

    setSubmitting(true);
    try {
      addRequest({
        id: newRequestId(),
        kind: 'sys-admin',
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        submittedAt: new Date().toISOString(),
        status: 'pending',
      });
      setDone(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <main className="sr-page">
        <Card className="sr-done">
          <div className="sr-done__badge">Pending approval</div>
          <h1 className="sr-done__title">SysAdmin registration submitted</h1>
          <p className="sr-done__text">
            Your existing SysAdmin will review your registration and assign your{' '}
            <strong>Admin ID</strong>. Once approved, sign in with your{' '}
            <strong>name</strong> and the <strong>Admin ID</strong> given to you.
          </p>
          <div className="sr-done__actions">
            <Button onClick={() => navigate('/sys-admin', { replace: true })}>
              Back to SysAdmin sign in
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
            <h1 className="sr-title">SysAdmin Registration</h1>
            <p className="sr-sub">
              Fill in your details. An existing SysAdmin will assign your Admin ID after review.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/sys-admin')}>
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
        </form>
      </Card>
    </main>
  );
}
