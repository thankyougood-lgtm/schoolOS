import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { useAuth } from '../../lib/useAuth';
import { loadUser, updateUser } from '../../data/auth';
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

const REG_KEY_PREFIX = 'chschool-registration-';
const LEGACY_REG_KEY = 'chschool-registration';

function userRegKey(userId: string): string {
  return `${REG_KEY_PREFIX}${userId}`;
}

function loadSubmission(userId: string | undefined): RegistrationSubmission | null {
  if (!userId) return null;

  const key = userRegKey(userId);
  const raw = localStorage.getItem(key);
  if (raw) {
    try {
      return JSON.parse(raw) as RegistrationSubmission;
    } catch {
      return null;
    }
  }

  const legacy = localStorage.getItem(LEGACY_REG_KEY);
  if (legacy) {
    try {
      const parsed = JSON.parse(legacy) as RegistrationSubmission;
      const session = loadUser();
      if (
        session &&
        parsed.email &&
        session.email &&
        parsed.email.toLowerCase() === session.email.toLowerCase()
      ) {
        localStorage.setItem(key, legacy);
        localStorage.removeItem(LEGACY_REG_KEY);
        return parsed;
      }
    } catch {
      /* ignore */
    }
  }

  return null;
}

function saveSubmission(userId: string, s: RegistrationSubmission): void {
  localStorage.setItem(userRegKey(userId), JSON.stringify(s));
}

function clearSubmission(userId: string): void {
  localStorage.removeItem(userRegKey(userId));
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

const DOWNLOAD_STYLES = `
  body { font-family: Inter, system-ui, sans-serif; padding: 24px; color: #0b1f3a; background: #fff; }
  .reg-verification { border: 2px solid #0b5cff; border-radius: 12px; padding: 28px; max-width: 720px; margin: 0 auto; }
  .reg-verification__head { display: flex; justify-content: space-between; align-items: center; padding-bottom: 16px; border-bottom: 2px solid #d9e2ec; margin-bottom: 20px; flex-wrap: wrap; gap: 12px; }
  .reg-verification__brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; }
  .reg-verification__seal { width: 40px; height: 40px; border-radius: 50%; background: #0b5cff; color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 800; letter-spacing: 0.04em; }
  .reg-verification__title { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #5b6b82; margin: 0; }
  .reg-verification__status { display: inline-flex; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; border: 1px solid currentColor; }
  .reg-verification__status--pending { color: #d97706; }
  .reg-verification__status--approved { color: #16a34a; }
  .reg-verification__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 24px; margin-bottom: 20px; }
  .reg-verification__field { display: flex; flex-direction: column; gap: 2px; }
  .reg-verification__label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: #5b6b82; }
  .reg-verification__value { font-size: 14px; font-weight: 600; }
  .reg-verification__token { padding: 16px; background: #f7f9fc; border: 1px dashed #d9e2ec; border-radius: 8px; text-align: center; margin-bottom: 16px; }
  .reg-verification__token-label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: #5b6b82; margin-bottom: 4px; }
  .reg-verification__token-value { font-family: ui-monospace, monospace; font-size: 20px; font-weight: 700; letter-spacing: 0.04em; color: #0b5cff; }
  .reg-verification__note { font-size: 12px; color: #5b6b82; text-align: center; padding-top: 16px; border-top: 1px solid #d9e2ec; margin: 0; }
`;

export default function RegistrationSection() {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  const [submission, setSubmission] = useState<RegistrationSubmission | null>(
    () => loadSubmission(userId),
  );
  const [form, setForm] = useState<FormData>(() => ({
    fullName: user?.name ?? '',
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
  const [showFull, setShowFull] = useState(false);
  const docRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSubmission(loadSubmission(userId));
    setJustSubmitted(false);
    setShowFull(false);
    setErrors({});
    setForm({
      fullName: user?.name ?? '',
      email: user?.email ?? '',
      phone: '',
      dob: '',
      grade: '',
      guardianName: '',
      guardianPhone: '',
      terms: false,
    });
  }, [userId, user?.email]);

  function update<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!userId) return;
    const errs = validate(form);
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setSubmitting(true);
    try {
      // TODO: POST /api/student/registration
      await new Promise((r) => setTimeout(r, 300));
      const next: RegistrationSubmission = {
        studentId: userId,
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
      saveSubmission(userId, next);
      // Sync key details to the user registry so SysAdmin sees them in Approvals
      updateUser(userId, {
        name: next.fullName,
        email: next.email,
        phone: next.phone,
        grade: next.grade,
      });
      setSubmission(next);
      setJustSubmitted(true);
      setShowFull(false);
    } finally {
      setSubmitting(false);
    }
  }

  function registerAnother() {
    if (userId) clearSubmission(userId);
    setSubmission(null);
    setForm({
      fullName: user?.name ?? '',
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
    setShowFull(false);
  }

  function handlePrint() {
    window.print();
  }

  function handleDownload() {
    const docEl = docRef.current;
    if (!docEl || !submission) return;
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Verification - ${submission.studentId}</title>
<style>${DOWNLOAD_STYLES}</style>
</head>
<body>
${docEl.outerHTML}
</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `verification-${submission.studentId}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  if (submission) {
    return (
      <div className="reg-pro">
        <div className="reg-pro__bar">
          <span className="reg-pro__bar-title">Registration</span>
          <div className="no-print">
            <Button variant="ghost" size="sm" onClick={registerAnother}>
              Register another
            </Button>
          </div>
        </div>

        {justSubmitted && (
          <div className="reg-pro__status" role="status">
            Pending approval — verification card ready
          </div>
        )}

        <div className="reg-compact-card">
          <div className="reg-compact-corner no-print">
            <Button size="sm" variant="outline" onClick={handleDownload}>
              <Icon name="file-text" />
              Download
            </Button>
            <Button size="sm" onClick={handlePrint}>
              <Icon name="check" />
              Print
            </Button>
          </div>

          <div className="reg-compact-head">
            <div className="reg-verification__brand">
              <span className="reg-verification__seal" aria-hidden="true">SOS</span>
              <div>
                <div>schoolOS</div>
                <p className="reg-verification__title">Verification Card</p>
              </div>
            </div>
            <span
              className={`reg-verification__status reg-verification__status--${submission.status}`}
            >
              {submission.status === 'approved' ? 'Verified' : 'Approval Pending'}
            </span>
          </div>

          <div className="reg-compact-grid">
            <div className="reg-verification__field">
              <span className="reg-verification__label">Name</span>
              <span className="reg-verification__value">{submission.fullName}</span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Student ID</span>
              <span className="reg-verification__value">{submission.studentId}</span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Grade</span>
              <span className="reg-verification__value">{submission.grade}</span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Token</span>
              <span
                className="reg-verification__value"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {submission.verificationToken}
              </span>
            </div>
          </div>

          <div className="reg-compact-foot">
            Submitted {new Date(submission.submittedAt).toLocaleString()}
          </div>
        </div>

        <div className="no-print" style={{ textAlign: 'center' }}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowFull((v) => !v)}
            aria-expanded={showFull}
          >
            {showFull ? 'Hide full document' : 'View full document'}
          </Button>
        </div>

        <div
          ref={docRef}
          className={`reg-verification ${showFull ? '' : 'reg-verification--hidden'}`}
        >
          <div className="reg-verification__head">
            <div className="reg-verification__brand">
              <span className="reg-verification__seal" aria-hidden="true">SOS</span>
              <div>
                <div>schoolOS</div>
                <p className="reg-verification__title">Student Verification Document</p>
              </div>
            </div>
            <span
              className={`reg-verification__status reg-verification__status--${submission.status}`}
            >
              {submission.status === 'approved' ? 'Verified' : 'Pending Approval'}
            </span>
          </div>

          <div className="reg-verification__grid">
            <div className="reg-verification__field">
              <span className="reg-verification__label">Student ID</span>
              <span className="reg-verification__value">{submission.studentId}</span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Full name</span>
              <span className="reg-verification__value">{submission.fullName}</span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Email</span>
              <span className="reg-verification__value">{submission.email}</span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Phone</span>
              <span className="reg-verification__value">{submission.phone}</span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Date of birth</span>
              <span className="reg-verification__value">
                {new Date(submission.dob).toLocaleDateString()}
              </span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Grade</span>
              <span className="reg-verification__value">{submission.grade}</span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Guardian</span>
              <span className="reg-verification__value">{submission.guardianName}</span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Guardian phone</span>
              <span className="reg-verification__value">{submission.guardianPhone}</span>
            </div>
            <div className="reg-verification__field">
              <span className="reg-verification__label">Submitted</span>
              <span className="reg-verification__value">
                {new Date(submission.submittedAt).toLocaleString()}
              </span>
            </div>
          </div>

          <div className="reg-verification__token">
            <div className="reg-verification__token-label">Verification token</div>
            <div className="reg-verification__token-value">
              {submission.verificationToken}
            </div>
          </div>

          <p className="reg-verification__note">
            This document certifies that the student above has submitted their registration.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="reg-pro">
      <div className="reg-pro__bar">
        <span className="reg-pro__bar-title">Registration</span>
      </div>

      <Card className="reg-pro__card">
        <form className="reg-pro__form" onSubmit={handleSubmit} noValidate>
          <div className="reg-pro__grid">
            <div className="reg-pro__field">
              <input
                className="form-input reg-pro__input"
                value={form.fullName}
                onChange={(e) => update('fullName', e.target.value)}
                placeholder="Full name"
                aria-label="Full name"
                autoComplete="name"
                aria-invalid={errors.fullName ? true : undefined}
              />
              {errors.fullName && <span className="form-error">{errors.fullName}</span>}
            </div>

            <div className="reg-pro__field">
              <input
                type="email"
                className="form-input reg-pro__input"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                placeholder="Email address"
                aria-label="Email"
                autoComplete="email"
                aria-invalid={errors.email ? true : undefined}
              />
              {errors.email && <span className="form-error">{errors.email}</span>}
            </div>

            <div className="reg-pro__field">
              <input
                type="tel"
                className="form-input reg-pro__input"
                value={form.phone}
                onChange={(e) => update('phone', e.target.value)}
                placeholder="Phone number"
                aria-label="Phone"
                autoComplete="tel"
                aria-invalid={errors.phone ? true : undefined}
              />
              {errors.phone && <span className="form-error">{errors.phone}</span>}
            </div>

            <div className="reg-pro__field">
              <input
                type="date"
                className="form-input reg-pro__input"
                value={form.dob}
                onChange={(e) => update('dob', e.target.value)}
                aria-label="Date of birth"
                title="Date of birth"
                aria-invalid={errors.dob ? true : undefined}
              />
              {errors.dob && <span className="form-error">{errors.dob}</span>}
            </div>

            <div className="reg-pro__field">
              <select
                className="form-input reg-pro__input"
                value={form.grade}
                onChange={(e) => update('grade', e.target.value)}
                aria-label="Grade"
                aria-invalid={errors.grade ? true : undefined}
              >
                <option value="">Grade</option>
                {GRADES.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
              {errors.grade && <span className="form-error">{errors.grade}</span>}
            </div>

            <div className="reg-pro__field">
              <input
                className="form-input reg-pro__input"
                value={form.guardianName}
                onChange={(e) => update('guardianName', e.target.value)}
                placeholder="Guardian name"
                aria-label="Guardian name"
                aria-invalid={errors.guardianName ? true : undefined}
              />
              {errors.guardianName && <span className="form-error">{errors.guardianName}</span>}
            </div>

            <div className="reg-pro__field">
              <input
                type="tel"
                className="form-input reg-pro__input"
                value={form.guardianPhone}
                onChange={(e) => update('guardianPhone', e.target.value)}
                placeholder="Guardian phone"
                aria-label="Guardian phone"
                aria-invalid={errors.guardianPhone ? true : undefined}
              />
              {errors.guardianPhone && <span className="form-error">{errors.guardianPhone}</span>}
            </div>
          </div>

          <div className="reg-pro__footer">
            <label className={`reg-pro__terms ${errors.terms ? 'is-error' : ''}`}>
              <input
                type="checkbox"
                checked={form.terms}
                onChange={(e) => update('terms', e.target.checked)}
                aria-label="Accept registration terms"
              />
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
    </div>
  );
}
