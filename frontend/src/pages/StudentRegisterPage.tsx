import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import {
  addRequest,
  newRequestId,
  loadRequests,
} from '../data/registrationRequests';
import {
  findUserByEmailOrPhone,
  normalizeEmail,
} from '../data/auth';
import './student-portal/RegistrationSection.css';
import './StudentRegisterPage.css';

interface FormData {
  fullName: string;
  email: string;
  phone: string;
  dob: string;
  grade: string;
  guardianName: string;
  guardianPhone: string;
  terms: boolean;
}

type Errors = Partial<Record<keyof FormData, string>>;

const GRADES = ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];

function validate(form: FormData): Errors {
  const e: Errors = {};
  if (form.fullName.trim().length < 2) e.fullName = 'Enter at least 2 characters.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
  if (!/^[+\d][\d\s-]{6,}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number.';
  if (!form.dob) e.dob = 'Select your date of birth.';
  else if (new Date(form.dob) >= new Date()) e.dob = 'Date must be in the past.';
  if (!form.grade) e.grade = 'Select your grade.';
  if (form.guardianName.trim().length < 2) e.guardianName = 'Enter guardian name.';
  if (!/^[+\d][\d\s-]{6,}$/.test(form.guardianPhone.trim())) e.guardianPhone = 'Enter a valid phone number.';
  if (!form.terms) e.terms = 'You must accept the terms.';
  return e;
}

export default function StudentRegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState<FormData>({
    fullName: '', email: '', phone: '', dob: '', grade: '',
    guardianName: '', guardianPhone: '', terms: false,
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

    // Reject if email/phone already used by an existing account
    const dup = findUserByEmailOrPhone(form.email, form.phone);
    if (dup.byEmail) { setErrors({ email: `Email already used by ${dup.byEmail.name}.` }); return; }
    if (dup.byPhone) { setErrors({ phone: `Phone already used by ${dup.byPhone.name}.` }); return; }

    // Reject duplicate pending request
    const reqs = loadRequests();
    if (reqs.some((r) => r.status === 'pending' && normalizeEmail(r.email) === normalizeEmail(form.email))) {
      setErrors({ email: 'A registration request with that email is already pending.' });
      return;
    }

    setSubmitting(true);
    try {
      // TODO: POST /api/student/registration-request
      await new Promise((r) => setTimeout(r, 350));
      addRequest({
        id: newRequestId(),
        kind: 'student',
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        dob: form.dob,
        grade: form.grade,
        guardianName: form.guardianName.trim(),
        guardianPhone: form.guardianPhone.trim(),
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
          <h1 className="sr-done__title">Registration submitted</h1>
          <p className="sr-done__text">
            Your school admin will review your registration and assign your{' '}
            <strong>Student ID</strong>. Once approved, sign in with your{' '}
            <strong>name</strong> and the <strong>Student ID</strong> given to
            you.
          </p>
          <div className="sr-done__actions">
            <Button onClick={() => navigate('/student-portal', { replace: true })}>
              Back to Student sign in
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
            <h1 className="sr-title">Student Registration</h1>
            <p className="sr-sub">
              Fill in your details. Your school will assign your Student ID after review.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/student-portal')}>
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
            <div className="reg-pro__field">
              <input type="date" className="form-input reg-pro__input"
                value={form.dob} onChange={(e) => update('dob', e.target.value)}
                aria-label="Date of birth" />
              {errors.dob && <span className="form-error">{errors.dob}</span>}
            </div>
            <div className="reg-pro__field">
              <select className="form-input reg-pro__input"
                value={form.grade} onChange={(e) => update('grade', e.target.value)}
                aria-label="Grade">
                <option value="">Grade</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              {errors.grade && <span className="form-error">{errors.grade}</span>}
            </div>
            <div className="reg-pro__field">
              <input className="form-input reg-pro__input" placeholder="Guardian name"
                value={form.guardianName} onChange={(e) => update('guardianName', e.target.value)}
                aria-label="Guardian name" />
              {errors.guardianName && <span className="form-error">{errors.guardianName}</span>}
            </div>
            <div className="reg-pro__field">
              <input type="tel" className="form-input reg-pro__input" placeholder="Guardian phone"
                value={form.guardianPhone} onChange={(e) => update('guardianPhone', e.target.value)}
                aria-label="Guardian phone" />
              {errors.guardianPhone && <span className="form-error">{errors.guardianPhone}</span>}
            </div>
          </div>

          <div className="reg-pro__footer">
            <label className={`reg-pro__terms ${errors.terms ? 'is-error' : ''}`}>
              <input type="checkbox" checked={form.terms}
                onChange={(e) => update('terms', e.target.checked)}
                aria-label="Accept registration terms" />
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
