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
import { registerUser } from '../lib/api';
import './StudentRegisterPage.css';

interface FormData {
  fullName: string;
  fatherName: string;
  email: string;
  phone: string;
  courses: string[];
  password: string;
  confirmPassword: string;
  terms: boolean;
}

type Errors = Partial<Record<keyof FormData, string>>;

function validate(form: FormData): Errors {
  const e: Errors = {};
  if (form.fullName.trim().length < 2) e.fullName = 'Enter at least 2 characters.';
  if (form.fatherName.trim().length < 2) e.fatherName = 'Enter father name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
  if (!/^[+\d][\d\s-]{6,}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number.';
  const cleanCourses = form.courses.map((c) => c.trim()).filter(Boolean);
  if (cleanCourses.length === 0) e.courses = 'Add at least one course you will teach.';
  const lowered = cleanCourses.map((c) => c.toLowerCase());
  if (new Set(lowered).size !== lowered.length) e.courses = 'Each course must be unique.';
  if (form.password.length < 8) e.password = 'Password must be at least 8 characters.';
  if (form.confirmPassword !== form.password) e.confirmPassword = 'Passwords do not match.';
  if (!form.terms) e.terms = 'You must accept the terms.';
  return e;
}

export default function TeacherRegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState<FormData>({
    fullName: '', fatherName: '', email: '', phone: '',
    courses: [''], password: '', confirmPassword: '', terms: false,
  });
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  function update<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function updateCourse(i: number, v: string) {
    setForm((f) => ({
      ...f,
      courses: f.courses.map((c, idx) => (idx === i ? v : c)),
    }));
    setErrors((e) => ({ ...e, courses: undefined }));
  }
  function addCourse() {
    setForm((f) => ({ ...f, courses: [...f.courses, ''] }));
  }
  function removeCourse(i: number) {
    setForm((f) => ({
      ...f,
      courses: f.courses.length > 1 ? f.courses.filter((_, idx) => idx !== i) : [''],
    }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errs = validate(form);
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    const dup = findUserByEmailOrPhone(form.email, form.phone);
    if (dup.byEmail) { setErrors({ email: `Email already used by ${dup.byEmail.name}.` }); return; }
    if (dup.byPhone) { setErrors({ phone: `Phone already used by ${dup.byPhone.name}.` }); return; }

    const reqs = loadRequests();
    if (reqs.some((r) => r.status === 'pending' && r.kind === 'teacher' &&
                        normalizeEmail(r.email) === normalizeEmail(form.email))) {
      setErrors({ email: 'A teacher registration with that email is already pending.' });
      return;
    }

    setSubmitError(null);
    setSubmitting(true);
    try {
      await registerUser({
        email: form.email.trim(),
        password: form.password,
        role: 'teacher',
        fullName: form.fullName,
        phone: form.phone,
      });
      const cleanCourses = form.courses.map((c) => c.trim()).filter(Boolean);
      addRequest({
        id: newRequestId(),
        kind: 'teacher',
        fullName: form.fullName.trim(),
        fatherName: form.fatherName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        courses: cleanCourses,
        submittedAt: new Date().toISOString(),
        status: 'pending',
      });
      setDone(true);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <main className="sr-page">
        <Card className="sr-done">
          <div className="sr-done__badge">Pending approval</div>
          <h1 className="sr-done__title">Teacher registration submitted</h1>
          <p className="sr-done__text">
            Your account was created and is waiting for SuperAdmin approval.
            Once approved, sign in with your <strong>email</strong> and{' '}
            <strong>password</strong>.
          </p>
          <div className="sr-done__actions">
            <Button onClick={() => navigate('/exam-entry', { replace: true })}>
              Back to Teacher sign in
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
            <h1 className="sr-title">Teacher Registration</h1>
            <p className="sr-sub">
              Fill in your details and the courses you will teach. SysAdmin will assign your Teacher ID after review.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/exam-entry')}>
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
              <input className="form-input reg-pro__input" placeholder="Father name"
                value={form.fatherName} onChange={(e) => update('fatherName', e.target.value)}
                aria-label="Father name" />
              {errors.fatherName && <span className="form-error">{errors.fatherName}</span>}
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

          <div className="reg-pro__field">
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
              Courses you will teach (you can add more than one)
            </label>
            {form.courses.map((c, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <input className="form-input reg-pro__input" placeholder={`Course ${i + 1}`}
                  value={c} onChange={(e) => updateCourse(i, e.target.value)}
                  aria-label={`Course ${i + 1}`} />
                <Button type="button" size="sm" variant="ghost"
                  onClick={() => removeCourse(i)}
                  aria-label={`Remove course ${i + 1}`}>
                  ✕
                </Button>
              </div>
            ))}
            <Button type="button" size="sm" variant="outline"
              onClick={addCourse} style={{ alignSelf: 'flex-start', marginTop: 6 }}>
              + Add another course
            </Button>
            {errors.courses && <span className="form-error">{errors.courses}</span>}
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
          {submitError && <div className="form-error" role="alert">{submitError}</div>}
        </form>
      </Card>
    </main>
  );
}
