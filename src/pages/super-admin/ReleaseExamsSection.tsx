import { useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../lib/useAuth';
import {
  loadAllExams,
  saveAllExams,
  type ExamStatus,
  type TeacherExam,
} from '../../data/examEntry';
import { ALL_DEMO_USERS } from '../../data/auth';
import { logAudit, generateExamCode } from '../../data/superAdmin';

const RELEASE_STATUSES: ExamStatus[] = ['scheduled', 'armed', 'live', 'ended'];

type ActionKind = 'arm' | 'start' | 'end' | 'extend';

export default function ReleaseExamsSection() {
  const { user } = useAuth();
  const [exams, setExams] = useState<TeacherExam[]>(() => loadAllExams());
  const [filter, setFilter] = useState<string>('');
  const [confirmAction, setConfirmAction] = useState<{ exam: TeacherExam; kind: ActionKind } | null>(null);
  const [issuedCode, setIssuedCode] = useState<{ examTitle: string; code: string } | null>(null);
  const [extendMinutes, setExtendMinutes] = useState('15');
  const [extendReason, setExtendReason] = useState('');
  const [extendError, setExtendError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setExams(loadAllExams());
  }, []);

  const visible = exams.filter((e) => RELEASE_STATUSES.includes(e.status));
  const filtered = filter ? visible.filter((e) => e.status === filter) : visible;

  function teacherName(teacherId: string) {
    return ALL_DEMO_USERS.find((u) => u.id === teacherId)?.name ?? 'Unknown';
  }

  function refresh() {
    setExams(loadAllExams());
  }

  function applyAction(exam: TeacherExam, kind: ActionKind) {
    if (!user) return;
    const all = loadAllExams();
    const now = new Date().toISOString();

    if (kind === 'arm') {
      const next = all.map((e) =>
        e.id === exam.id ? { ...e, status: 'armed' as ExamStatus, updatedAt: now } : e,
      );
      saveAllExams(next);
      logAudit(user, 'exam.arm', 'exam', exam.id, { examTitle: exam.title });
      refresh();
      setNotice(`"${exam.title}" armed.`);
    } else if (kind === 'start') {
      const code = generateExamCode();
      const next = all.map((e) =>
        e.id === exam.id
          ? { ...e, status: 'live' as ExamStatus, examCode: code, startedAt: now, updatedAt: now }
          : e,
      );
      saveAllExams(next);
      logAudit(user, 'exam.start', 'exam', exam.id, { examTitle: exam.title });
      refresh();
      setIssuedCode({ examTitle: exam.title, code });
    } else if (kind === 'end') {
      const next = all.map((e) =>
        e.id === exam.id ? { ...e, status: 'ended' as ExamStatus, updatedAt: now } : e,
      );
      saveAllExams(next);
      logAudit(user, 'exam.end', 'exam', exam.id, { examTitle: exam.title });
      refresh();
      setNotice(`"${exam.title}" ended. All active attempts force-submitted.`);
    }
    setTimeout(() => setNotice(null), 4000);
  }

  function confirmExtend() {
    if (!confirmAction || !user) return;
    const mins = parseInt(extendMinutes, 10);
    if (!Number.isFinite(mins) || mins < 1 || mins > 240) {
      setExtendError('Minutes must be between 1 and 240.');
      return;
    }
    if (extendReason.trim().length < 3) {
      setExtendError('Please give a short reason.');
      return;
    }
    const exam = confirmAction.exam;
    const base = exam.effectiveEndAt || exam.scheduledEnd;
    const baseDate = base ? new Date(base) : new Date();
    const newEnd = new Date(baseDate.getTime() + mins * 60_000).toISOString();

    const all = loadAllExams();
    const next = all.map((e) =>
      e.id === exam.id ? { ...e, effectiveEndAt: newEnd, updatedAt: new Date().toISOString() } : e,
    );
    saveAllExams(next);
    logAudit(user, 'exam.extend', 'exam', exam.id, {
      examTitle: exam.title,
      minutes: mins,
      reason: extendReason.trim(),
    });
    refresh();
    setConfirmAction(null);
    setExtendMinutes('15');
    setExtendReason('');
    setExtendError(null);
    setNotice(`Extended "${exam.title}" by ${mins} minutes.`);
    setTimeout(() => setNotice(null), 4000);
  }

  function effectiveEnd(exam: TeacherExam) {
    return exam.effectiveEndAt || exam.scheduledEnd;
  }

  function isExtended(exam: TeacherExam) {
    return !!exam.effectiveEndAt && exam.effectiveEndAt !== exam.scheduledEnd;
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
            {RELEASE_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {notice && <div className="sa-note" role="status">{notice}</div>}

      {filtered.length === 0 ? (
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
                  <th>Teacher</th>
                  <th>Course</th>
                  <th>Status</th>
                  <th>Schedule</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ex) => (
                  <tr key={ex.id}>
                    <td>{ex.title}</td>
                    <td>{teacherName(ex.teacherId)}</td>
                    <td>{ex.course}</td>
                    <td>
                      <span className={`sa-badge sa-badge--${ex.status}`}>
                        {ex.status}
                      </span>
                    </td>
                    <td>
                      {ex.scheduledStart ? (
                        <div style={{ fontSize: 12, lineHeight: 1.5 }}>
                          {new Date(ex.scheduledStart).toLocaleString()}
                          {' → '}
                          {effectiveEnd(ex)
                            ? new Date(effectiveEnd(ex)!).toLocaleString()
                            : '—'}
                          {isExtended(ex) && (
                            <span className="sa-badge sa-badge--live" style={{ marginLeft: 6 }}>
                              extended
                            </span>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                    <td>
                      <div className="sa-row-actions">
                        {ex.status === 'scheduled' && (
                          <Button
                            size="sm"
                            onClick={() => setConfirmAction({ exam: ex, kind: 'arm' })}
                          >
                            Arm
                          </Button>
                        )}
                        {ex.status === 'armed' && (
                          <Button
                            size="sm"
                            onClick={() => setConfirmAction({ exam: ex, kind: 'start' })}
                          >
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Confirm modal for arm/start/end */}
      <Modal
        open={!!confirmAction && confirmAction.kind !== 'extend'}
        onClose={() => setConfirmAction(null)}
        title={
          confirmAction?.kind === 'arm'
            ? 'Arm exam?'
            : confirmAction?.kind === 'start'
            ? 'Start exam?'
            : 'End exam?'
        }
      >
        {confirmAction && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              {confirmAction.kind === 'arm' && (
                <>
                  <strong>{confirmAction.exam.title}</strong> will be marked as{' '}
                  <strong>armed</strong> — ready for the Start click.
                </>
              )}
              {confirmAction.kind === 'start' && (
                <>
                  <strong>{confirmAction.exam.title}</strong> will go{' '}
                  <strong>live</strong>. An exam code will be generated — you
                  must share it with students before they can begin.
                </>
              )}
              {confirmAction.kind === 'end' && (
                <>
                  <strong>{confirmAction.exam.title}</strong> will end now.
                  All active attempts will be force-submitted.
                </>
              )}
            </p>
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setConfirmAction(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (confirmAction) {
                    applyAction(confirmAction.exam, confirmAction.kind);
                    setConfirmAction(null);
                  }
                }}
              >
                {confirmAction.kind === 'arm' && 'Arm'}
                {confirmAction.kind === 'start' && 'Start'}
                {confirmAction.kind === 'end' && 'End'}
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* Extend modal */}
      <Modal
        open={!!confirmAction && confirmAction.kind === 'extend'}
        onClose={() => setConfirmAction(null)}
        title="Extend exam time"
      >
        {confirmAction && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              Extend <strong>{confirmAction.exam.title}</strong>. Applies to
              the whole cohort. Will be logged in the audit log.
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
              <Button variant="ghost" onClick={() => setConfirmAction(null)}>
                Cancel
              </Button>
              <Button onClick={confirmExtend}>Extend</Button>
            </div>
          </>
        )}
      </Modal>

      {/* Exam code reveal modal */}
      <Modal
        open={!!issuedCode}
        onClose={() => setIssuedCode(null)}
        title="Exam code issued"
      >
        {issuedCode && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              Share this code with students of{' '}
              <strong>{issuedCode.examTitle}</strong>. This is the only time it
              is shown in plaintext — it will not be visible again.
            </p>
            <div className="sa-exam-code">{issuedCode.code}</div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
              Real backend: store hashed, only relay to students.
            </p>
            <div className="form-actions">
              <Button onClick={() => setIssuedCode(null)}>Done</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
