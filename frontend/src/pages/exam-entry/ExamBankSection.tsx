import { Fragment, useCallback, useEffect, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { MathText } from '../../components/ui/MathText';
import { apiJson } from '../../lib/authApi';
import type { ExamEntryOutletContext } from '../ExamEntryPage';

const STATUSES = ['draft', 'scheduled', 'armed', 'live', 'ended', 'review', 'published', 'archived'];

interface ApiExam {
  id: string;
  course_id: string;
  title: string;
  duration_minutes: number;
  scheduled_start: string | null;
  scheduled_end: string | null;
  status: string;
  time_extension_seconds: number;
  published_at: string | null;
  target_grades: string[];
  target_sections: string[];
}

interface ApiQuestion {
  id: string;
  order: number;
  prompt: string;
  options: string[];
  correct_option: number;
  points: number;
}

export default function ExamBankSection() {
  const navigate = useNavigate();
  const { activeCourse } = useOutletContext<ExamEntryOutletContext>();

  const [exams, setExams] = useState<ApiExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Record<string, ApiQuestion[]>>({});
  const [deleteTarget, setDeleteTarget] = useState<ApiExam | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reentryCode, setReentryCode] = useState<{ examId: string; examTitle: string; code: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadExams = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const all = await apiJson<ApiExam[]>('/exams');
      setExams(all.filter((e) => e.course_id === activeCourse.id));
    } catch {
      setError('Could not load exams from the server.');
    } finally {
      setLoading(false);
    }
  }, [activeCourse.id]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  async function toggleView(exam: ApiExam) {
    if (viewingId === exam.id) {
      setViewingId(null);
      return;
    }
    setViewingId(exam.id);
    if (!questions[exam.id]) {
      try {
        const qs = await apiJson<ApiQuestion[]>(`/exams/${exam.id}/questions`);
        setQuestions((cur) => ({ ...cur, [exam.id]: qs }));
      } catch {
        setNotice('Could not load questions.');
      }
    }
  }

  async function submitForReview(exam: ApiExam) {
    setNotice(null);
    if (!exam.scheduled_start || !exam.scheduled_end) {
      setNotice('Edit the exam and set a start and end before submitting.');
      return;
    }
    setBusyId(exam.id);
    try {
      await apiJson(`/exams/${exam.id}/schedule`, {
        method: 'POST',
        body: JSON.stringify({
          scheduled_start: exam.scheduled_start,
          scheduled_end: exam.scheduled_end,
        }),
      });
      setNotice(`"${exam.title}" submitted for SuperAdmin review.`);
      await loadExams();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not submit the exam.');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await apiJson(`/exams/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadExams();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not delete the exam.');
    } finally {
      setBusyId(null);
    }
  }

  async function showReentryCode(exam: ApiExam) {
    setNotice(null);
    setBusyId(exam.id);
    try {
      let code: string;
      try {
        const res = await apiJson<{ reentry_code: string }>(`/exams/${exam.id}/reentry-code`);
        code = res.reentry_code;
      } catch {
        await apiJson(`/exams/${exam.id}/reentry-code`, { method: 'POST' });
        const res = await apiJson<{ reentry_code: string }>(`/exams/${exam.id}/reentry-code`);
        code = res.reentry_code;
      }
      setReentryCode({ examId: exam.id, examTitle: exam.title, code });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not load the re-entry code.');
    } finally {
      setBusyId(null);
    }
  }

  async function rotateReentryCode(examTitle: string, examId: string) {
    setBusyId(examId);
    try {
      await apiJson(`/exams/${examId}/reentry-code`, { method: 'POST' });
      const res = await apiJson<{ reentry_code: string }>(`/exams/${examId}/reentry-code`);
      setReentryCode({ examId, examTitle, code: res.reentry_code });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not rotate the re-entry code.');
    } finally {
      setBusyId(null);
    }
  }

  const filtered = statusFilter ? exams.filter((e) => e.status === statusFilter) : exams;

  return (
    <div className="ee-section">
      <div className="ee-section-head">
        <h2>Exam Bank — {activeCourse.title}</h2>
        <div className="ee-head-actions">
          <div className="ee-filter">
            <label htmlFor="bank-filter">Status</label>
            <select
              id="bank-filter"
              className="form-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <Button size="sm" onClick={() => navigate('/exam-entry/create')}>
            + New Exam
          </Button>
        </div>
      </div>

      {notice && <div className="ee-note" role="status">{notice}</div>}
      {error && <div className="ee-note" role="alert">{error}</div>}

      {loading ? (
        <Card><p className="ee-empty">Loading exams…</p></Card>
      ) : filtered.length === 0 ? (
        <Card>
          <p className="ee-empty">
            {statusFilter
              ? `No exams with status "${statusFilter}" in this course.`
              : `No exams yet in ${activeCourse.title}. Click "New Exam" to create your first one.`}
          </p>
        </Card>
      ) : (
        <Card>
          <div className="ee-table-wrap">
            <table className="ee-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Duration</th>
                  <th>Who takes it</th>
                  <th>Schedule</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ex) => (
                  <Fragment key={ex.id}>
                    <tr>
                      <td>{ex.title}</td>
                      <td>
                        <span className={`ee-badge ee-badge--${ex.status}`}>{ex.status}</span>
                      </td>
                      <td>{ex.duration_minutes} min</td>
                      <td style={{ fontSize: 12 }}>
                        {ex.target_grades.length > 0 || ex.target_sections.length > 0
                          ? `${ex.target_grades.join(', ') || 'All grades'} · ${ex.target_sections.length > 0 ? ex.target_sections.map((s) => `Section ${s}`).join(', ') : 'All sections'}`
                          : 'All students'}
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {ex.scheduled_start ? (
                          <>
                            {new Date(ex.scheduled_start).toLocaleString()} →{' '}
                            {ex.scheduled_end ? new Date(ex.scheduled_end).toLocaleString() : '—'}
                          </>
                        ) : '—'}
                      </td>
                      <td>
                        <div className="ee-row-actions">
                          {ex.status === 'draft' && (
                            <>
                              <Button
                                size="sm"
                                onClick={() => void submitForReview(ex)}
                                disabled={busyId === ex.id}
                              >
                                Submit
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => navigate(`/exam-entry/create?edit=${ex.id}`)}
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setDeleteTarget(ex)}
                              >
                                Delete
                              </Button>
                            </>
                          )}
                          <Button size="sm" variant="outline" onClick={() => void toggleView(ex)}
                            aria-expanded={viewingId === ex.id}>
                            {viewingId === ex.id ? 'Hide' : 'View'}
                          </Button>
                          {ex.status !== 'draft' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void showReentryCode(ex)}
                              disabled={busyId === ex.id}
                            >
                              Re-entry code
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {viewingId === ex.id && (
                      <tr>
                        <td colSpan={6}>
                          {!questions[ex.id] ? (
                            <div className="ee-note">Loading questions…</div>
                          ) : questions[ex.id].length === 0 ? (
                            <div className="ee-note">This exam has no questions yet.</div>
                          ) : (
                            <div className="ee-questions-view">
                              {questions[ex.id].map((q) => (
                                <div key={q.id} className="ee-question-view">
                                  <p className="ee-question-view__prompt">
                                    Q{q.order}. <MathText text={q.prompt} />{' '}
                                    <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 400 }}>
                                      ({q.points} pt)
                                    </span>
                                  </p>
                                  <ul className="ee-question-view__opts">
                                    {q.options.map((opt, i) => (
                                      <li key={i} className={q.correct_option === i ? 'is-correct' : ''}>
                                        {String.fromCharCode(65 + i)}. <MathText text={opt} />
                                        {q.correct_option === i ? ' ✓' : ''}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete exam?">
        <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
          {deleteTarget
            ? `"${deleteTarget.title}" will be permanently removed from your exam bank.`
            : ''}
        </p>
        <div className="form-actions">
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button onClick={() => void confirmDelete()} disabled={!!busyId}>Delete</Button>
        </div>
      </Modal>

      <Modal open={!!reentryCode} onClose={() => setReentryCode(null)} title="Re-entry code">
        {reentryCode && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              For <strong>{reentryCode.examTitle}</strong>. Give this only to a
              student who left the exam and must resume. It is never shown to students
              automatically. This view is logged.
            </p>
            <div className="sa-exam-code">{reentryCode.code}</div>
            <div className="form-actions">
              <Button
                variant="outline"
                disabled={!!busyId}
                onClick={() => void rotateReentryCode(reentryCode.examTitle, reentryCode.examId)}
              >
                Rotate
              </Button>
              <Button onClick={() => setReentryCode(null)}>Done</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
