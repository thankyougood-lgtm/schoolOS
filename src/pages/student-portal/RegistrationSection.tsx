import { useState, type FormEvent } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../lib/useAuth';
import './RegistrationSection.css';

interface RegistrationSubmission {
  studentId: string;
  fullName: string;
  email: string;
  phone: string;
  dob: string;
  grade: string;
  guardianName: string;
  guardianPhone: string;
  verificationToken: string;
  submittedAt: string;
  status: 'pending' | 'approved';
}

const REG_KEY = 'chschool-registration';

function loadSubmission(): RegistrationSubmission | null {
  try {
    const raw = localStorage.getItem(REG_KEY);
    return raw ? (JSON.parse(raw) as RegistrationSubmission) : null;
  } catch {
    return null;
  }
}

function saveSubmission(s: RegistrationSubmission) {
  localStorage.setItem(REG_KEY, JSON.stringify(s));
}

function generateStudentId() {
  const year = new Date().getFullYear();
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `STU-${year}-${digits}`;
}

function generateToken() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (n: number) =>
    Array.from(
      { length: n },
      () => chars[Math.floor(Math.random() * chars.length)],
    ).join('');
  return `VER-${part(4)}-${part(4)}`;
}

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

function validate(form: FormData): Errors {
  const e: Errors = {};
  if (form.fullName.trim().length < 2)
    e.fullName = 'Enter at least 2 characters.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
    e.email = 'Enter a valid email address.';
  if (!/^[+\d][\d\s-]{6,}$/.test(form.phone.trim()))
    e.phone = 'Enter a valid phone number.';
  if (!form.dob) e.dob = 'Select your date of birth.';
  else if (new Date(form.dob) >= new Date()) e.dob = 'Date must be in the past.';
  if (!form.grade) e.grade = 'Select your grade.';
  if (form.guardianName.trim().length < 2)
    e.guardianName = 'Enter guardian name.';
  if (!/^[+\d][\d\s-]{6,}$/.test(form.guardianPhone.trim()))
    e.guardianPhone = 'Enter a valid phone number.';
  if (!form.terms) e.terms = 'You must accept the terms.';
  return e;
}

const GRADES = ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];

export default function RegistrationSection() {
  const { user } = useAuth();
  const [submission, setSubmission] = useState<RegistrationSubmission | null>(
    () => loadSubmission(),
  );
  const [form, setForm] = useState<FormData>(() => ({
    fullName: '',
    email: user?.email ?? '',
    phone: '',
    dob: '',
    grade: '',
    guardianName: '',
    guardianPhone: '',
    terms: false,
  }));
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);

  function update<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errs = validate(form);
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setSubmitting(true);
    try {
      // TODO: POST /api/student/registration
      await new Promise((r) => setTimeout(r, 400));
      const next: RegistrationSubmission = {
        studentId: generateStudentId(),
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        dob: form.dob,
        grade: form.grade,
        guardianName: form.guardianName.trim(),
        guardianPhone: form.guardianPhone.trim(),
        verificationToken: generateToken(),
        submittedAt: new Date().toISOString(),
        status: 'pending',
      };
      saveSubmission(next);
      setSubmission(next);
      setJustSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  }

  function registerAnother() {
    localStorage.removeItem(REG_KEY);
    setSubmission(null);
    setForm({
      fullName: '',
      email: user?.email ?? '',
      phone: '',
      dob: '',
      grade: '',
      guardianName: '',
      guardianPhone: '',
      terms: false,
    });
    setErrors({});
    setJustSubmitted(false);
  }

  function handlePrint() {
    window.print();
  }

  if (submission) {
    return (
      <div className="sp-section">
        <div className="sp-section-head">
          <h2>Registration</h2>
          <div className="sp-head-actions no-print">
            <Button variant="ghost" size="sm" onClick={registerAnother}>
              Register another
            </Button>
          </div>
        </div>

        {justSubmitted && (
          <div className="reg-success-banner" role="status">
            Registration submitted successfully — your verification document is
            ready below.
          </div>
        )}

        <div className="reg-verification">
          <div className="reg-verification__head">
            <div className="reg-verification__brand">
              <span className="reg-verification__seal" aria-hidden="true">
                SOS
              </span>
              <div>
                <div>schoolOS</div>
                <p className="reg-verification__title">
                  Student Verification Document
                </p>
              </div>
            </div>
            <span
              className={`reg-verification__status reg-verification__status--${submission.status}`}
            >
              {submission.status === 'approved'
                ? 'Verified'
                : 'Pending Approval'}
            </span>
          </div>

          <div className="reg-verification__grid">
            <div className="reg-verification__field">
              <span className="reg-verification__label">Student ID</span>
              <span className="reg-verification__value">
                {submission.studentId}
              </span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Full name</span>
              <span className="reg-verification__value">
                {submission.fullName}
              </span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Email</span>
              <span className="reg-verification__value">
                {submission.email}
              </span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Phone</span>
              <span className="reg-verification__value">
                {submission.phone}
              </span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Date of birth</span>
              <span className="reg-verification__value">
                {new Date(submission.dob).toLocaleDateString()}
              </span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Grade</span>
              <span className="reg-verification__value">
                {submission.grade}
              </span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Guardian</span>
              <span className="reg-verification__value">
                {submission.guardianName}
              </span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Guardian phone</span>
              <span className="reg-verification__value">
                {submission.guardianPhone}
              </span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Submitted</span>
              <span className="reg-verification__value">
                {new Date(submission.submittedAt).toLocaleString()}
              </span>
            </div>
          </div>

          <div className="reg-verification__token">
            <div className="reg-verification__token-label">
              Verification token
            </div>
            <div className="reg-verification__token-value">
              {submission.verificationToken}
            </div>
          </div>

          <p className="reg-verification__note">
            This document certifies that the student above has submitted their
            registration. Present it to your teacher or school administrator
            for approval.
          </p>

          <div className="reg-verification__actions no-print">
            <Button size="sm" onClick={handlePrint}>
              Print
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled
              title="Coming soon — backend not connected"
            >
              Download PDF <span className="badge-soon">soon</span>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Registration</h2>
      </div>

      <Card>
        <h3 className="sp-card-title">How to Register</h3>
        <ol className="reg-steps">
          <li>
            <strong>Fill in your details</strong> — name, email, phone, date of
            birth.
          </li>
          <li>
            <strong>Select your grade</strong> and add your guardian’s contact.
          </li>
          <li>
            <strong>Accept the terms</strong> and submit the form.
          </li>
          <li>
            <strong>Get your verification document</strong> — with your student
            ID and verification token. Print it or show it to your teacher for
            approval.
          </li>
        </ol>
      </Card>

      <Card>
        <h3 className="sp-card-title">Registration Form</h3>
        <form className="reg-form" onSubmit={handleSubmit} noValidate>
          <div className="reg-form-grid">
            <div className="form-field form-field--full">
              <label htmlFor="reg-fullName">Full name</label>
              <input
                id="reg-fullName"
                className="form-input"
                value={form.fullName}
                onChange={(e) => update('fullName', e.target.value)}
                autoComplete="name"
                aria-invalid={errors.fullName ? true : undefined}
                aria-describedby={errors.fullName ? 'reg-err-fullName' : undefined}
              />
              {errors.fullName && (
                <div id="reg-err-fullName" className="form-error" role="alert">
                  {errors.fullName}
                </div>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="reg-email">Email</label>
              <input
                id="reg-email"
                type="email"
                className="form-input"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                autoComplete="email"
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? 'reg-err-email' : undefined}
              />
              {errors.email && (
                <div id="reg-err-email" className="form-error" role="alert">
                  {errors.email}
                </div>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="reg-phone">Phone</label>
              <input
                id="reg-phone"
                type="tel"
                className="form-input"
                value={form.phone}
                onChange={(e) => update('phone', e.target.value)}
                autoComplete="tel"
                placeholder="+251 911 234 567"
                aria-invalid={errors.phone ? true : undefined}
                aria-describedby={errors.phone ? 'reg-err-phone' : undefined}
              />
              {errors.phone && (
                <div id="reg-err-phone" className="form-error" role="alert">
                  {errors.phone}
                </div>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="reg-dob">Date of birth</label>
              <input
                id="reg-dob"
                type="date"
                className="form-input"
                value={form.dob}
                onChange={(e) => update('dob', e.target.value)}
                aria-invalid={errors.dob ? true : undefined}
                aria-describedby={errors.dob ? 'reg-err-dob' : undefined}
              />
              {errors.dob && (
                <div id="reg-err-dob" className="form-error" role="alert">
                  {errors.dob}
                </div>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="reg-grade">Grade</label>
              <select
                id="reg-grade"
                className="form-input"
                value={form.grade}
                onChange={(e) => update('grade', e.target.value)}
                aria-invalid={errors.grade ? true : undefined}
                aria-describedby={errors.grade ? 'reg-err-grade' : undefined}
              >
                <option value="">Select grade…</option>
                {GRADES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              {errors.grade && (
                <div id="reg-err-grade" className="form-error" role="alert">
                  {errors.grade}
                </div>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="reg-guardianName">Guardian name</label>
              <input
                id="reg-guardianName"
                className="form-input"
                value={form.guardianName}
                onChange={(e) => update('guardianName', e.target.value)}
                aria-invalid={errors.guardianName ? true : undefined}
                aria-describedby={
                  errors.guardianName ? 'reg-err-guardianName' : undefined
                }
              />
              {errors.guardianName && (
                <div
                  id="reg-err-guardianName"
                  className="form-error"
                  role="alert"
                >
                  {errors.guardianName}
                </div>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="reg-guardianPhone">Guardian phone</label>
              <input
                id="reg-guardianPhone"
                type="tel"
                className="form-input"
                value={form.guardianPhone}
                onChange={(e) => update('guardianPhone', e.target.value)}
                placeholder="+251 911 234 567"
                aria-invalid={errors.guardianPhone ? true : undefined}
                aria-describedby={
                  errors.guardianPhone ? 'reg-err-guardianPhone' : undefined
                }
              />
              {errors.guardianPhone && (
                <div
                  id="reg-err-guardianPhone"
                  className="form-error"
                  role="alert"
                >
                  {errors.guardianPhone}
                </div>
              )}
            </div>
          </div>

          <label
            className={`reg-checkbox ${errors.terms ? 'is-error' : ''}`}
          >
            <input
              type="checkbox"
              checked={form.terms}
              onChange={(e) => update('terms', e.target.checked)}
              aria-invalid={errors.terms ? true : undefined}
              aria-describedby={errors.terms ? 'reg-err-terms' : undefined}
            />
            <span>
              I confirm the information above is correct and I accept the
              registration terms.
            </span>
          </label>
          {errors.terms && (
            <div id="reg-err-terms" className="form-error" role="alert">
              {errors.terms}
            </div>
          )}

          <div className="sp-form-actions">
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Submitting…' : 'Submit Registration'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
