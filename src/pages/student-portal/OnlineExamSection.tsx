import { useState } from 'react';
import { useFetch } from '../../lib/api';
import { mockExams, type StudentExam } from '../../data/studentPortal';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

export default function OnlineExamSection() {
  const { data, source, loading, retry } = useFetch<StudentExam[]>(
    '/api/student/exams',
    mockExams,
  );
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (loading || !data) {
    return <div className="sp-loading">Loading exams…</div>;
  }

  function submitCode(examId: string) {
    setError(null);
    if (!/^[A-Z0-9]{4,}$/i.test(code)) {
      setError('Code must be at least 4 alphanumeric characters.');
      return;
    }
    setSuccess(`Code accepted for ${examId}. Waiting for backend…`);
    setCode('');
    setCodeFor(null);
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Online Exam</h2>
        <div className="sp-head-actions">
          {source === 'fallback' && (
            <Button variant="ghost" size="sm" onClick={retry}>
              Retry
            </Button>
          )}
        </div>
      </div>

      {source === 'fallback' && (
        <div className="sp-note">
          Showing sample data — backend not connected yet.
        </div>
      )}
      {success && <div className="sp-success">{success}</div>}

      <Card>
        <div className="sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Exam</th>
                <th>Course</th>
                <th>Start</th>
                <th>Duration</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.map((exam) => (
                <tr key={exam.id}>
                  <td>{exam.title}</td>
                  <td>{exam.course}</td>
                  <td>{new Date(exam.startAt).toLocaleString()}</td>
                  <td>{exam.durationMinutes} min</td>
                  <td>
                    <span className={`sp-badge sp-badge--${exam.status}`}>
                      {exam.status}
                    </span>
                  </td>
                  <td>
                    <div className="sp-row-actions">
                      {exam.status === 'live' ? (
                        <Button
                          size="sm"
                          onClick={() => {
                            setCodeFor(exam.id);
                            setError(null);
                            setSuccess(null);
                            setCode('');
                          }}
                        >
                          Enter Exam
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled
                          title="Not available"
                        >
                          Locked
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {codeFor && (
        <Card>
          <h3 className="sp-card-title">
            Enter exam code — {codeFor}
          </h3>
          <div className="sp-form">
            <div className="sp-form-row">
              <label htmlFor="exam-code">Exam code</label>
              <input
                id="exam-code"
                type="text"
                className="sp-input"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. AB12CD"
                autoComplete="off"
                autoFocus
              />
            </div>
            {error && <div className="sp-error">{error}</div>}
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
              <Button size="sm" onClick={() => submitCode(codeFor)}>
                Submit Code
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
