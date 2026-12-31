import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { apiJson } from '../../lib/authApi';

interface ApiExam {
  id: string;
  course_id: string;
  title: string;
  duration_minutes: number;
  scheduled_start: string | null;
  scheduled_end: string | null;
  status: string;
  published_at: string | null;
  time_extension_seconds: number;
}

const FILTER_STATUSES = ['scheduled', 'armed', 'live', 'ended', 'review', 'published', 'archived'];

type ActionKind = 'arm' | 'start' | 'end' | 'extend' | 'review' | 'publish' | 'archive';

export default function ReleaseExamsSection() {
  const [exams, setExams] = useState<ApiExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [confirmAction, setConfirmAction] = useState<{ exam: ApiExam; kind: ActionKind } | null>(null);
  const [issuedCode, setIssuedCode] = useState<{ examTitle: string; code: string } | null>(null);
  const [extendMinutes, setExtendMinutes] = useState('15');
  const [extendReason, setExtendReason] = useState('');
  const [extendError, setExtendError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const all = await apiJson<ApiExam[]>('/exams');
      setExams(all.filter((e) => e.status !== 'draft'));
    } catch {
      setError('Could not load exams from the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  async function revealExamCode(exam: ApiExam) {
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ exam_code: string }>(`/exams/${exam.id}/exam-code`);
      setIssuedCode({ examTitle: exam.title, code: res.exam_code });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No exam code has been issued yet.');
    } finally {
      setBusy(false);
    }
  }

  async function applyAction(exam: ApiExam, kind: ActionKind) {
    setBusy(true);
    setError(null);
    try {
      if (kind === 'start') {
        await apiJson(`/exams/${exam.id}/start`, { method: 'POST' });
        await apiJson(`/exams/${exam.id}/exam-code`, { method: 'POST' });
        const code = await apiJson<{ exam_code: string }>(`/exams/${exam.id}/exam-code`);
        setIssuedCode({ examTitle: exam.title, code: code.exam_code });
        flash(`"${exam.title}" is live.`);
      } else {
        await apiJson(`/exams/${exam.id}/${kind}`, { method: 'POST' });
        flash(`"${exam.title}" moved to ${kind}.`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete the action.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmExtend() {
    if (!confirmAction) return;
    const mins = parseInt(extendMinutes, 10);
    if (!Number.isFinite(mins) || mins < 1 || mins > 240) {
      setExtendError('Minutes must be between 1 and 240.');
      return;
    }
    if (extendReason.trim().length < 3) {
      setExtendError('Give a short reason.');
      return;
    }
    setBusy(true);
    setExtendError(null);
    try {
      await apiJson(`/exams/${confirmAction.exam.id}/extend`, {
        method: 'POST',
        body: JSON.stringify({ seconds: mins * 60, reason: extendReason.trim() }),
      });
      setConfirmAction(null);
      setExtendMinutes('15');
      setExtendReason('');
      flash(`Extended "${confirmAction.exam.title}" by ${mins} minutes.`);
      await load();
    } catch (err) {
      setExtendError(err instanceof Error ? err.message : 'Could not extend the exam.');
    } finally {
      setBusy(false);
    }
  }

  const filtered = filter ? exams.filter((e) => e.status === filter) : exams;

  function actionLabel(kind: ActionKind): string {
    return kind.charAt(0).toUpperCase() + kind.slice(1);
  }

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>Release Exams</h2>
        <div className="sa-filter">
          <label htmlFor="rel-filter">Status</label>
          <select
            id="rel-filter"
            className="form-input"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All</option>
            {FILTER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {notice && <div className="sa-note" role="status">{notice}</div>}
      {error && <div className="sa-note" role="alert">{error}</div>}

      {loading ? (
        <Card><p className="sa-empty">Loading exams…</p></Card>
      ) : filtered.length === 0 ? (
        <Card>
          <p className="sa-empty">
            {filter
              ? `No exams with status "${filter}".`
              : 'No prepared exams yet. Teachers must submit exams for review first.'}
          </p>
        </Card>
      ) : (
        <Card>
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Exam</th>
                  <th>Status</th>
                  <th>Schedule</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ex) => (
                  <tr key={ex.id}>
                    <td>{ex.title}</td>
                    <td>
                      <span className={`sa-badge sa-badge--${ex.status}`}>{ex.status}</span>
                    </td>
                    <td style={{ fontSize: 12, lineHeight: 1.5 }}>
                      {ex.scheduled_start ? (
                        <>
                          {new Date(ex.scheduled_start).toLocaleString()} →{' '}
                          {ex.scheduled_end ? new Date(ex.scheduled_end).toLocaleString() : '—'}
                          {ex.time_extension_seconds > 0 && (
                            <span className="sa-badge sa-badge--live" style={{ marginLeft: 6 }}>
                              +{Math.round(ex.time_extension_seconds / 60)} min
                            </span>
                          )}
                        </>
                      ) : '—'}
                    </td>
                    <td>
                      <div className="sa-row-actions">
                        {ex.status === 'scheduled' && (
                          <Button size="sm" onClick={() => setConfirmAction({ exam: ex, kind: 'arm' })}>
                            Arm
                          </Button>
                        )}
                        {ex.status === 'armed' && (
                          <Button size="sm" onClick={() => setConfirmAction({ exam: ex, kind: 'start' })}>
                            Start
                          </Button>
                        )}
                        {ex.status === 'live' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setConfirmAction({ exam: ex, kind: 'extend' });
                                setExtendError(null);
                              }}
                            >
                              Extend
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirmAction({ exam: ex, kind: 'end' })}
                            >
                              End
                            </Button>
                          </>
                        )}
                        {ex.status === 'ended' && (
                          <Button size="sm" onClick={() => setConfirmAction({ exam: ex, kind: 'review' })}>
                            Review
                          </Button>
                        )}
                        {ex.status === 'review' && (
                          <Button size="sm" onClick={() => setConfirmAction({ exam: ex, kind: 'publish' })}>
                            Publish
                          </Button>
                        )}
                        {ex.status === 'published' && (
                          <Button size="sm" onClick={() => setConfirmAction({ exam: ex, kind: 'archive' })}>
                            Archive
                          </Button>
                        )}
                        {(ex.status === 'armed' || ex.status === 'live' || ex.status === 'ended' ||
                          ex.status === 'review' || ex.status === 'published') && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void revealExamCode(ex)}
                          >
                            View exam code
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
      )}

      <Modal
        open={!!confirmAction && confirmAction.kind !== 'extend'}
        onClose={() => setConfirmAction(null)}
        title={confirmAction ? `${actionLabel(confirmAction.kind)} exam?` : ''}
      >
        {confirmAction && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              <strong>{confirmAction.exam.title}</strong> will move to{' '}
              <strong>{confirmAction.kind}</strong>.
              {confirmAction.kind === 'start' && ' A new exam code is issued for students.'}
              {confirmAction.kind === 'end' && ' All active attempts are force-submitted.'}
              {confirmAction.kind === 'publish' && ' Scores become visible to students.'}
            </p>
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setConfirmAction(null)}>Cancel</Button>
              <Button
                disabled={busy}
                onClick={() => {
                  const action = confirmAction;
                  setConfirmAction(null);
                  void applyAction(action.exam, action.kind);
                }}
              >
                {actionLabel(confirmAction.kind)}
              </Button>
            </div>
          </>
        )}
      </Modal>

      <Modal
        open={!!confirmAction && confirmAction.kind === 'extend'}
        onClose={() => setConfirmAction(null)}
        title="Extend exam time"
      >
        {confirmAction && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              Extend <strong>{confirmAction.exam.title}</strong> for the whole cohort.
              This is recorded in the audit log.
            </p>
            <div className="form-field">
              <label htmlFor="ext-mins">Minutes to add (1–240)</label>
              <input
                id="ext-mins"
                type="number"
                min={1}
                max={240}
                className="form-input"
                value={extendMinutes}
                onChange={(e) => setExtendMinutes(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="ext-reason">Reason</label>
              <textarea
                id="ext-reason"
                className="form-input"
                rows={2}
                value={extendReason}
                onChange={(e) => setExtendReason(e.target.value)}
                placeholder="e.g. network outage during exam"
              />
            </div>
            {extendError && <div className="sa-error" role="alert">{extendError}</div>}
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setConfirmAction(null)}>Cancel</Button>
              <Button onClick={() => void confirmExtend()} disabled={busy}>Extend</Button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={!!issuedCode} onClose={() => setIssuedCode(null)} title="Exam code">
        {issuedCode && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              Share this code with students of <strong>{issuedCode.examTitle}</strong>.
              Students need it to start. This reveal is recorded in the audit log.
            </p>
            <div className="sa-exam-code">{issuedCode.code}</div>
            <div className="form-actions">
              <Button onClick={() => setIssuedCode(null)}>Done</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
