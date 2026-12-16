import { Fragment, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { MathText } from '../../components/ui/MathText';
import { useAuth } from '../../lib/useAuth';
import {
  loadAllExams,
  loadExamsForTeacher,
  saveAllExams,
  type ExamStatus,
  type TeacherExam,
} from '../../data/examEntry';
import { logAudit } from '../../data/superAdmin';

const STATUSES: ExamStatus[] = ['draft', 'scheduled', 'armed', 'live', 'ended'];

export default function ExamBankSection() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const teacherId = user?.id ?? '';

  const [exams, setExams] = useState<TeacherExam[]>(() =>
    teacherId ? loadExamsForTeacher(teacherId) : [],
  );
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TeacherExam | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (teacherId) setExams(loadExamsForTeacher(teacherId));
  }, [teacherId]);

  const filtered = statusFilter
    ? exams.filter((e) => e.status === statusFilter)
    : exams;

  function confirmDelete() {
    if (!deleteTarget) return;
    const all = loadAllExams();
    const next = all.filter((e) => e.id !== deleteTarget.id);
    saveAllExams(next);
    setExams(teacherId ? loadExamsForTeacher(teacherId) : []);
    setDeleteTarget(null);
  }

  function submitForReview(exam: TeacherExam) {
    setNotice(null);
    if (exam.questions.length === 0) {
      setNotice('Add at least one question before submitting.');
      return;
    }
    if (!exam.scheduledStart || !exam.scheduledEnd) {
      setNotice('Set the schedule (start and end) before submitting.');
      return;
    }
    const all = loadAllExams();
    const next = all.map((e) =>
      e.id === exam.id ? { ...e, status: 'scheduled' as ExamStatus, updatedAt: new Date().toISOString() } : e,
    );
    saveAllExams(next);
    if (user) {
      logAudit(user, 'exam.submit', 'exam', exam.id, { examTitle: exam.title });
    }
    setExams(teacherId ? loadExamsForTeacher(teacherId) : []);
    setNotice(`"${exam.title}" submitted for SuperAdmin review.`);
    setTimeout(() => setNotice(null), 3000);
  }

  return (
    <div className="ee-section">
      <div className="ee-section-head">
        <h2>Exam Bank</h2>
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
              {STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <Button size="sm" onClick={() => navigate('/exam-entry/create')}>
            + New Exam
          </Button>
        </div>
      </div>

      {notice && <div className="ee-note" role="status">{notice}</div>}

      {filtered.length === 0 ? (
        <Card>
          <p className="ee-empty">
            {statusFilter
              ? `No exams with status "${statusFilter}".`
              : 'No exams yet. Click "New Exam" to create your first one.'}
          </p>
        </Card>
      ) : (
        <Card>
          <div className="ee-table-wrap">
            <table className="ee-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Course</th>
                  <th>Status</th>
                  <th>Duration</th>
                  <th>Questions</th>
                  <th>Updated</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ex) => (
                  <Fragment key={ex.id}>
                    <tr>
                      <td>{ex.title}</td>
                      <td>{ex.course}</td>
                      <td>
                        <span className={`ee-badge ee-badge--${ex.status}`}>
                          {ex.status}
                        </span>
                      </td>
                      <td>{ex.durationMinutes} min</td>
                      <td>{ex.questions.length}</td>
                      <td>{new Date(ex.updatedAt).toLocaleDateString()}</td>
                      <td>
                        <div className="ee-row-actions">
                          {ex.status === 'draft' && (
                            <Button
                              size="sm"
                              onClick={() => submitForReview(ex)}
                            >
                              Submit
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setViewingId(viewingId === ex.id ? null : ex.id)
                            }
                            aria-expanded={viewingId === ex.id}
                          >
                            {viewingId === ex.id ? 'Hide' : 'View'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              navigate(`/exam-entry/create?edit=${ex.id}`)
                            }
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
                        </div>
                      </td>
                    </tr>
                    {viewingId === ex.id && (
                      <tr>
                        <td colSpan={7}>
                          {ex.questions.length === 0 ? (
                            <div className="ee-note">
                              This exam has no questions yet.
                            </div>
                          ) : (
                            <div className="ee-questions-view">
                              {ex.questions.map((q) => (
                                <div key={q.id} className="ee-question-view">
                                  <p className="ee-question-view__prompt">
                                    Q{q.order}. <MathText text={q.prompt} />{' '}
                                    <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 400 }}>
                                      ({q.points} pt)
                                    </span>
                                  </p>
                                  {q.imageBase64 && (
                                    <img
                                      src={q.imageBase64}
                                      alt="Question diagram"
                                      className="ee-question-view__img"
                                    />
                                  )}
                                  <ul className="ee-question-view__opts">
                                    {q.options.map((opt, i) => (
                                      <li key={i} className={q.correctOption === i ? 'is-correct' : ''}>
                                        {String.fromCharCode(65 + i)}.{' '}
                                        <MathText text={opt} />
                                        {q.correctOption === i ? ' ✓' : ''}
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

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete exam?"
      >
        <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
          {deleteTarget
            ? `"${deleteTarget.title}" will be permanently removed from your exam bank.`
            : ''}
        </p>
        <div className="form-actions">
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button onClick={confirmDelete}>Delete</Button>
        </div>
      </Modal>
    </div>
  );
}
