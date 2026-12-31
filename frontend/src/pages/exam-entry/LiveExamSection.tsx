import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { apiJson } from '../../lib/authApi';
import type { ExamEntryOutletContext } from '../ExamEntryPage';

interface ApiExam {
  id: string;
  course_id: string;
  title: string;
  status: string;
}

interface AwayEventInfo {
  type: string;
  started_at: string;
  resumed_at: string | null;
}

interface MonitorStudent {
  attempt_id: string;
  student_name: string;
  student_email: string;
  grade: string;
  section: string;
  status: string;
  remaining_seconds: number;
  lapsed_at: string | null;
  re_entry_count: number;
  away_events: AwayEventInfo[];
}

interface MonitorData {
  exam_id: string;
  title: string;
  status: string;
  server_time: string;
  students: MonitorStudent[];
}

export default function LiveExamSection() {
  const { activeCourse } = useOutletContext<ExamEntryOutletContext>();
  const [liveExams, setLiveExams] = useState<ApiExam[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [monitor, setMonitor] = useState<MonitorData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nullifyTarget, setNullifyTarget] = useState<MonitorStudent | null>(null);
  const [busy, setBusy] = useState(false);

  const loadExams = useCallback(async () => {
    try {
      const all = await apiJson<ApiExam[]>('/exams');
      const live = all.filter((e) => e.course_id === activeCourse.id && e.status === 'live');
      setLiveExams(live);
      setSelectedId((cur) => (cur && live.some((e) => e.id === cur) ? cur : live[0]?.id ?? ''));
    } catch {
      setError('Could not load live exams from the server.');
    }
  }, [activeCourse.id]);

  const loadMonitor = useCallback(async (examId: string) => {
    if (!examId) { setMonitor(null); return; }
    try {
      setMonitor(await apiJson<MonitorData>(`/exams/${examId}/live-monitor`));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the live monitor.');
    }
  }, []);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  useEffect(() => {
    void loadMonitor(selectedId);
    if (!selectedId) return;
    const id = setInterval(() => void loadMonitor(selectedId), 5000);
    return () => clearInterval(id);
  }, [selectedId, loadMonitor]);

  async function confirmNullify() {
    if (!nullifyTarget || !selectedId) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await apiJson(`/exams/${selectedId}/attempts/${nullifyTarget.attempt_id}/invalidate`, {
        method: 'POST',
      });
      setNotice(`${nullifyTarget.student_email}'s result was nullified.`);
      setNullifyTarget(null);
      await loadMonitor(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not nullify the result.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ee-section">
      <div className="ee-section-head">
        <h2>Live Exam — {activeCourse.title}</h2>
        {selectedId && (
          <Button size="sm" variant="outline" onClick={() => void loadMonitor(selectedId)}>
            Refresh
          </Button>
        )}
      </div>

      {notice && <div className="ee-note" role="status">{notice}</div>}
      {error && <div className="ee-note" role="alert">{error}</div>}

      {liveExams.length === 0 ? (
        <Card>
          <p className="ee-empty">
            No live exam in {activeCourse.title} right now. This tab shows students
            who leave the exam page during a live exam.
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <div className="sr-filter">
              <label htmlFor="live-exam">Live exam</label>
              <select
                id="live-exam"
                className="form-input"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {liveExams.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.title}</option>
                ))}
              </select>
            </div>
          </Card>

          {monitor && (
            <Card>
              <h3 style={{ marginTop: 0, fontSize: 15 }}>Students in this exam</h3>
              {monitor.students.length === 0 ? (
                <p className="ee-empty">No student has started this exam yet.</p>
              ) : (
                <div className="ee-table-wrap">
                  <table className="ee-table">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Grade</th>
                        <th>Section</th>
                        <th>Status</th>
                        <th>Away events</th>
                        <th>Re-entries</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {monitor.students.map((s) => (
                        <tr key={s.attempt_id}>
                          <td>{s.student_name || s.student_email}<br /><small>{s.student_email}</small></td>
                          <td>{s.grade || '—'}</td>
                          <td>{s.section || '—'}</td>
                          <td>
                            {s.status === 'reentry_required' ? (
                              <span className="ee-badge ee-badge--live" style={{ background: 'var(--danger, #c0392b)' }}>
                                Left exam — waiting for re-entry
                              </span>
                            ) : s.status}
                          </td>
                          <td>
                            {s.away_events.length === 0 ? 'None' : (
                              <ul style={{ margin: 0, paddingLeft: 16 }}>
                                {s.away_events.map((ev, i) => (
                                  <li key={i}>
                                    {ev.type} at {new Date(ev.started_at).toLocaleTimeString()}
                                    {ev.resumed_at ? ' (resumed)' : ' (not resumed)'}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                          <td>{s.re_entry_count}</td>
                          <td>
                            {s.status !== 'invalidated' && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setNullifyTarget(s)}
                                disabled={busy}
                              >
                                Nullify result
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </>
      )}

      <Modal
        open={!!nullifyTarget}
        onClose={() => setNullifyTarget(null)}
        title="Nullify this result?"
      >
        <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
          {nullifyTarget
            ? `${nullifyTarget.student_email}'s attempt will be cancelled with score 0. The student cannot continue or see a result for this exam.`
            : ''}
        </p>
        <div className="form-actions">
          <Button variant="ghost" onClick={() => setNullifyTarget(null)}>Cancel</Button>
          <Button onClick={() => void confirmNullify()} disabled={busy}>Nullify</Button>
        </div>
      </Modal>
    </div>
  );
}
