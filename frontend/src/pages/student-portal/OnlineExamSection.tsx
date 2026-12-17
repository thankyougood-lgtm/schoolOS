import { useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import {
  loadAllExams,
  type TeacherExam,
} from '../../data/examEntry';

function fmtDate(iso?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString();
}

export default function OnlineExamSection() {
  const [live, setLive] = useState<TeacherExam[]>([]);
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function refresh() {
    setLoading(true);
    const all = loadAllExams();
    setLive(all.filter((e) => e.status === 'live'));
    setLoading(false);
  }

  useEffect(() => {
    refresh();
    // Poll for newly released exams every 15 seconds
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
  }, []);

  function submitCode(exam: TeacherExam) {
    setError(null);
    setSuccess(null);
    if (!/^[A-Z0-9]{4,}$/i.test(code.trim())) {
      setError('Code must be at least 4 alphanumeric characters.');
      return;
    }
    const expected = exam.examCode;
    if (expected && code.trim().toUpperCase() !== expected.toUpperCase()) {
      setError('That code is not correct for this exam. Ask your teacher.');
      return;
    }
    setSuccess(`Code accepted for "${exam.title}". Redirecting to exam…`);
    setCode('');
    setCodeFor(null);
  }

  if (loading) {
    return <div className="sp-loading">Loading exams…</div>;
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Online Exam</h2>
        <div className="sp-head-actions">
          <Button variant="ghost" size="sm" onClick={refresh}>
            Refresh
          </Button>
        </div>
      </div>

      {success && <div className="sp-success" role="status">{success}</div>}

      {live.length === 0 ? (
        <Card>
          <p className="sp-empty">
            No exams released yet. Check back when your teacher or
            SuperAdmin starts an exam.
          </p>
        </Card>
      ) : (
        <div className="sp-section">
          {live.map((exam) => (
            <Card key={exam.id}>
              <div className="oe-card-head">
                <div>
                  <h3 className="oe-title">{exam.title}</h3>
                  <div className="oe-course">{exam.course}</div>
                </div>
                <span className="sp-badge sp-badge--live">live</span>
              </div>

              <div className="oe-meta-grid">
                <div className="oe-meta">
                  <div className="oe-meta-label">Session</div>
                  <div className="oe-meta-value">
                    {exam.startedAt ? new Date(exam.startedAt).toLocaleDateString() : 'Today'}
                  </div>
                </div>
                <div className="oe-meta">
                  <div className="oe-meta-label">Released at</div>
                  <div className="oe-meta-value">{fmtDate(exam.startedAt)}</div>
                </div>
                <div className="oe-meta">
                  <div className="oe-meta-label">Duration</div>
                  <div className="oe-meta-value">{exam.durationMinutes} min</div>
                </div>
                <div className="oe-meta">
                  <div className="oe-meta-label">Ends at</div>
                  <div className="oe-meta-value">
                    {fmtDate(exam.effectiveEndAt || exam.scheduledEnd)}
                  </div>
                </div>
              </div>

              <div className="oe-actions">
                <Button
                  size="sm"
                  onClick={() => {
                    setCodeFor(exam.id);
                    setCode('');
                    setError(null);
                    setSuccess(null);
                  }}
                >
                  Enter Exam
                </Button>
              </div>

              {codeFor === exam.id && (
                <div className="oe-code-box">
                  <div className="form-field">
                    <label htmlFor={`code-${exam.id}`}>
                      Exam code (ask your teacher)
                    </label>
                    <input
                      id={`code-${exam.id}`}
                      className="form-input"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="e.g. AB12CD"
                      autoComplete="off"
                      autoFocus
                    />
                  </div>
                  {error && <div className="sp-error" role="alert">{error}</div>}
                  <div className="sp-form-actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setCodeFor(null);
                        setCode('');
                        setError(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button size="sm" onClick={() => submitCode(exam)}>
                      Submit Code
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
