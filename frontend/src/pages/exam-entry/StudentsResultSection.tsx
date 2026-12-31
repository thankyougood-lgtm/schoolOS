import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { apiFetch, apiJson } from '../../lib/authApi';
import type { ExamEntryOutletContext } from '../ExamEntryPage';

interface ApiExam {
  id: string;
  course_id: string;
  title: string;
  status: string;
}

interface AttemptRow {
  attempt_id: string;
  student_email: string;
  student_grade: string;
  student_section: string;
  score: number;
  status: string;
  submitted_at: string | null;
  re_entry_count: number;
  regraded: boolean;
  total_time_on_task_ms: number;
  flagged_questions: number;
  away_events: number;
}

interface QuestionStat {
  question_id: string;
  order: number;
  prompt: string;
  correct_option: number;
  points: number;
  answered_count: number;
  correct_count: number;
  avg_time_on_task_ms: number;
}

interface ResultsData {
  exam_id: string;
  title: string;
  status: string;
  attempts: AttemptRow[];
  question_stats: QuestionStat[];
}

const RESULT_STATUSES = ['ended', 'review', 'published', 'archived'];

export default function StudentsResultSection() {
  const { activeCourse } = useOutletContext<ExamEntryOutletContext>();
  const [exams, setExams] = useState<ApiExam[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [results, setResults] = useState<ResultsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [correctEdit, setCorrectEdit] = useState<Record<string, number>>({});

  const loadExams = useCallback(async () => {
    try {
      const all = await apiJson<ApiExam[]>('/exams');
      const mine = all.filter((e) => e.course_id === activeCourse.id);
      setExams(mine);
      setSelectedId((cur) => (cur && mine.some((e) => e.id === cur) ? cur : mine[0]?.id ?? ''));
    } catch {
      setError('Could not load exams.');
    }
  }, [activeCourse.id]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const loadResults = useCallback(async (examId: string) => {
    if (!examId) { setResults(null); return; }
    setLoading(true);
    setError(null);
    setResults(null);
    setCorrectEdit({});
    try {
      const data = await apiJson<ResultsData>(`/exams/${examId}/results`);
      setResults(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Results are not available yet.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  const selectedExam = exams.find((e) => e.id === selectedId);

  useEffect(() => {
    if (selectedExam && RESULT_STATUSES.includes(selectedExam.status)) {
      void loadResults(selectedId);
    } else {
      setResults(null);
      setError(selectedExam ? 'Results appear once the exam has ended.' : null);
    }
  }, [selectedId, selectedExam, loadResults]);

  async function transition(action: 'review' | 'publish' | 'archive') {
    if (!selectedId) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await apiJson(`/exams/${selectedId}/${action}`, { method: 'POST' });
      setNotice(`Exam moved to ${action === 'archive' ? 'archived' : action === 'publish' ? 'published' : 'review'}.`);
      await loadExams();
      await loadResults(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the exam state.');
    } finally {
      setBusy(false);
    }
  }

  async function exportResults() {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/exams/${selectedId}/export.xlsx`);
      if (!res.ok) throw new Error('Export is only available after review starts.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `exam-${selectedId}-results.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export results.');
    } finally {
      setBusy(false);
    }
  }

  async function saveCorrection(stat: QuestionStat) {
    if (!selectedId || !results) return;
    const newKey = correctEdit[stat.question_id] ?? stat.correct_option;
    if (newKey === stat.correct_option) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ regraded_attempts: number }>(
        `/exams/${selectedId}/questions/${stat.question_id}`,
        { method: 'PATCH', body: JSON.stringify({ correct_option: newKey }) },
      );
      setNotice(`Answer key corrected. ${res.regraded_attempts} attempt(s) re-graded.`);
      await loadResults(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply the correction.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ee-section">
      <div className="ee-section-head">
        <h2>Student Results — {activeCourse.title}</h2>
      </div>

      {notice && <div className="ee-note" role="status">{notice}</div>}
      {error && <div className="ee-note" role="alert">{error}</div>}

      {exams.length === 0 ? (
        <Card>
          <p className="ee-empty">
            No exams in {activeCourse.title} yet. Create one from
            &ldquo;Create New Exam&rdquo; to see results here.
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <div className="sr-filter">
              <label htmlFor="sr-exam">Select exam</label>
              <select
                id="sr-exam"
                className="form-input"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.status})
                  </option>
                ))}
              </select>
            </div>
          </Card>

          {selectedExam && RESULT_STATUSES.includes(selectedExam.status) && (
            <Card>
              <div className="ee-row-actions">
                {selectedExam.status === 'ended' && (
                  <Button size="sm" onClick={() => void transition('review')} disabled={busy}>
                    Start review
                  </Button>
                )}
                {selectedExam.status === 'review' && (
                  <Button size="sm" onClick={() => void transition('publish')} disabled={busy}>
                    Publish results
                  </Button>
                )}
                {selectedExam.status === 'published' && (
                  <Button size="sm" onClick={() => void transition('archive')} disabled={busy}>
                    Archive exam
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => void exportResults()} disabled={busy}>
                  Export .xlsx
                </Button>
              </div>
            </Card>
          )}

          {loading ? (
            <Card><p className="ee-empty">Loading results…</p></Card>
          ) : results && (
            <>
              <Card>
                <h3 style={{ marginTop: 0, fontSize: 15 }}>Attempts</h3>
                {results.attempts.length === 0 ? (
                  <p className="ee-empty">No attempts were submitted.</p>
                ) : (
                  <div className="ee-table-wrap">
                    <table className="ee-table">
                      <thead>
                        <tr>
                          <th>Student</th>
                          <th>Grade</th>
                          <th>Section</th>
                          <th>Score</th>
                          <th>Status</th>
                          <th>Away</th>
                          <th>Flags</th>
                          <th>Time on task</th>
                          <th>Re-entries</th>
                        </tr>
                      </thead>
                      <tbody>
                        {results.attempts.map((a) => (
                          <tr key={a.attempt_id}>
                            <td>{a.student_email}</td>
                            <td>{a.student_grade || '—'}</td>
                            <td>{a.student_section || '—'}</td>
                            <td>{a.score}{a.regraded ? ' (re-graded)' : ''}</td>
                            <td>{a.status}</td>
                            <td>{a.away_events}</td>
                            <td>{a.flagged_questions}</td>
                            <td>{Math.round(a.total_time_on_task_ms / 1000)}s</td>
                            <td>{a.re_entry_count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              <Card>
                <h3 style={{ marginTop: 0, fontSize: 15 }}>Per-question stats</h3>
                {(results.status === 'review' || results.status === 'published') && (
                  <div className="ee-inline-hint">
                    Correcting an answer key re-grades every attempt and is recorded in the audit log.
                  </div>
                )}
                <div className="ee-table-wrap">
                  <table className="ee-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Prompt</th>
                        <th>Answered</th>
                        <th>Correct</th>
                        <th>Avg time</th>
                        <th>Answer key</th>
                        {(results.status === 'review' || results.status === 'published') && <th></th>}
                      </tr>
                    </thead>
                    <tbody>
                      {results.question_stats.map((stat) => (
                        <tr key={stat.question_id}>
                          <td>{stat.order}</td>
                          <td style={{ maxWidth: 280 }}>{stat.prompt}</td>
                          <td>{stat.answered_count}</td>
                          <td>{stat.correct_count}</td>
                          <td>{Math.round(stat.avg_time_on_task_ms / 1000)}s</td>
                          <td>
                            {(results.status === 'review' || results.status === 'published') ? (
                              <select
                                className="form-input"
                                aria-label={`Correct option for question ${stat.order}`}
                                value={correctEdit[stat.question_id] ?? stat.correct_option}
                                onChange={(e) =>
                                  setCorrectEdit((c) => ({
                                    ...c,
                                    [stat.question_id]: Number(e.target.value),
                                  }))
                                }
                              >
                                {['A', 'B', 'C', 'D'].map((letter, i) => (
                                  <option key={letter} value={i}>Option {letter}</option>
                                ))}
                              </select>
                            ) : (
                              `Option ${String.fromCharCode(65 + stat.correct_option)}`
                            )}
                          </td>
                          {(results.status === 'review' || results.status === 'published') && (
                            <td>
                              <Button
                                size="sm"
                                onClick={() => void saveCorrection(stat)}
                                disabled={busy || (correctEdit[stat.question_id] ?? stat.correct_option) === stat.correct_option}
                              >
                                Save key
                              </Button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
