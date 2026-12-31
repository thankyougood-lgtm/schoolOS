import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { apiJson } from '../../lib/authApi';

interface ApiExam {
  id: string;
  title: string;
  status: string;
}

interface ResultsData {
  exam_id: string;
  title: string;
  attempts: {
    score: number;
    away_events: number;
    regraded: boolean;
    total_time_on_task_ms: number;
  }[];
  question_stats: {
    order: number;
    prompt: string;
    correct_option: number;
    answered_count: number;
    correct_count: number;
    avg_time_on_task_ms: number;
    points: number;
  }[];
}

const RESULT_STATUSES = ['ended', 'review', 'published', 'archived'];

export default function AnalysisSection() {
  const [exams, setExams] = useState<ApiExam[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [data, setData] = useState<ResultsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadExams = useCallback(async () => {
    try {
      const all = await apiJson<ApiExam[]>('/exams');
      const ready = all.filter((e) => RESULT_STATUSES.includes(e.status));
      setExams(ready);
      setSelectedId((cur) => (cur && ready.some((e) => e.id === cur) ? cur : ready[0]?.id ?? ''));
    } catch {
      setError('Could not load exams.');
    }
  }, []);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  useEffect(() => {
    if (!selectedId) { setData(null); return; }
    let active = true;
    (async () => {
      try {
        const res = await apiJson<ResultsData>(`/exams/${selectedId}/results`);
        if (active) { setData(res); setError(null); }
      } catch {
        if (active) setError('Could not load results for this exam.');
      }
    })();
    return () => { active = false; };
  }, [selectedId]);

  const attempts = data?.attempts ?? [];
  const avgScore = attempts.length
    ? (attempts.reduce((s, a) => s + a.score, 0) / attempts.length).toFixed(1)
    : '—';
  const totalAway = attempts.reduce((s, a) => s + a.away_events, 0);

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>Analysis</h2>
      </div>

      {error && <div className="sa-note" role="alert">{error}</div>}

      {exams.length === 0 ? (
        <Card>
          <p className="sa-empty">No ended exams yet. Analysis appears once an exam ends.</p>
        </Card>
      ) : (
        <>
          <Card>
            <div className="sa-filter">
              <label htmlFor="an-exam">Select exam</label>
              <select
                id="an-exam"
                className="form-input"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.title}</option>
                ))}
              </select>
            </div>
          </Card>

          {data && (
            <>
              <Card>
                <div className="sa-row-actions" style={{ gap: 24 }}>
                  <div><strong>Attempts:</strong> {attempts.length}</div>
                  <div><strong>Average score:</strong> {avgScore}</div>
                  <div><strong>Away events:</strong> {totalAway}</div>
                </div>
              </Card>
              <Card>
                <div className="sa-table-wrap">
                  <table className="sa-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Prompt</th>
                        <th>Answered</th>
                        <th>Correct</th>
                        <th>Avg time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.question_stats.map((q) => (
                        <tr key={q.order}>
                          <td>{q.order}</td>
                          <td style={{ maxWidth: 320 }}>{q.prompt}</td>
                          <td>{q.answered_count}</td>
                          <td>{q.correct_count}</td>
                          <td>{Math.round(q.avg_time_on_task_ms / 1000)}s</td>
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
