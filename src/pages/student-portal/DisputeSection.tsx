import { useEffect, useState } from 'react';
import { useFetch } from '../../lib/api';
import {
  mockDisputes,
  mockExams,
  type StudentDispute,
} from '../../data/studentPortal';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

export default function DisputeSection() {
  const { data, source, loading, retry } = useFetch<StudentDispute[]>(
    '/api/student/disputes',
    mockDisputes,
  );
  const [disputes, setDisputes] = useState<StudentDispute[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [examTitle, setExamTitle] = useState('');
  const [questionNumber, setQuestionNumber] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (data) setDisputes(data);
  }, [data]);

  if (loading) {
    return <div className="sp-loading">Loading disputes…</div>;
  }

  function send() {
    setError(null);
    if (!examTitle || !questionNumber || !message.trim()) {
      setError('Please fill in exam, question number, and message.');
      return;
    }
    const next: StudentDispute = {
      id: `D-${String(disputes.length + 1).padStart(2, '0')}`,
      examTitle,
      questionNumber: Number(questionNumber),
      status: 'open',
      message: message.trim(),
      createdAt: new Date().toISOString(),
    };
    setDisputes((cur) => [next, ...cur]);
    setShowForm(false);
    setExamTitle('');
    setQuestionNumber('');
    setMessage('');
    setNotice('Added locally — backend sync pending.');
    setTimeout(() => setNotice(null), 2500);
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Dispute</h2>
        <div className="sp-head-actions">
          {source === 'fallback' && (
            <Button variant="ghost" size="sm" onClick={retry}>
              Retry
            </Button>
          )}
          <Button size="sm" onClick={() => setShowForm((v) => !v)}>
            {showForm ? 'Close' : 'New Dispute'}
          </Button>
        </div>
      </div>

      {source === 'fallback' && (
        <div className="sp-note">
          Showing sample data — backend not connected yet.
        </div>
      )}
      {notice && <div className="sp-success">{notice}</div>}

      {showForm && (
        <Card>
          <h3 className="sp-card-title">New dispute</h3>
          <div className="sp-form">
            <div className="sp-form-row">
              <label htmlFor="d-exam">Exam</label>
              <select
                id="d-exam"
                className="sp-select"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
              >
                <option value="">Select an exam…</option>
                {mockExams.map((e) => (
                  <option key={e.id} value={e.title}>
                    {e.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="sp-form-row">
              <label htmlFor="d-qnum">Question number</label>
              <input
                id="d-qnum"
                type="number"
                min={1}
                className="sp-input"
                value={questionNumber}
                onChange={(e) => setQuestionNumber(e.target.value)}
              />
            </div>
            <div className="sp-form-row">
              <label htmlFor="d-msg">Message</label>
              <textarea
                id="d-msg"
                className="sp-textarea"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>
            {error && <div className="sp-error">{error}</div>}
            <div className="sp-form-actions">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowForm(false);
                  setError(null);
                }}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={send}>
                Send
              </Button>
            </div>
          </div>
        </Card>
      )}

      {disputes.length === 0 ? (
        <Card>
          <p className="sp-empty">
            No disputes yet. Use “New Dispute” to submit one.
          </p>
        </Card>
      ) : (
        <Card>
          <ul className="sp-list">
            {disputes.map((d) => (
              <li key={d.id} className="sp-list-item">
                <div>
                  <div className="sp-list-title">
                    {d.examTitle} — Q{d.questionNumber}
                  </div>
                  <div className="sp-list-meta">{d.message}</div>
                  <div className="sp-list-meta">
                    {new Date(d.createdAt).toLocaleString()}
                  </div>
                </div>
                <span className={`sp-badge sp-badge--${d.status}`}>
                  {d.status}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
