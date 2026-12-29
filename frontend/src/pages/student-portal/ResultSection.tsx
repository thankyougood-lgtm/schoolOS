import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useFetch } from '../../lib/api';

interface ApiResult {
  exam_id: string;
  exam_title: string;
  attempt_id: string;
  score: number | null;
  status: string;
  submitted_at: string | null;
  published_at: string | null;
}

interface ResultsResponse {
  results: ApiResult[];
}

export default function ResultSection() {
  const { data, error, loading, retry } = useFetch<ResultsResponse>('/results');

  if (loading) {
    return <div className="sp-loading">Loading results…</div>;
  }

  if (error || !data) {
    return (
      <div className="sp-section">
        <div className="sp-section-head">
          <h2>Result</h2>
          <div className="sp-head-actions">
            <Button variant="ghost" size="sm" onClick={retry}>
              Retry
            </Button>
          </div>
        </div>
        <Card>
          <p className="sp-empty">{error ?? 'Could not load results.'}</p>
        </Card>
      </div>
    );
  }

  const results = data.results;

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Result</h2>
      </div>

      {results.length === 0 ? (
        <Card>
          <p className="sp-empty">No published results yet.</p>
        </Card>
      ) : (
        <Card>
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>Exam</th>
                  <th>Score</th>
                  <th>Status</th>
                  <th>Published</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.attempt_id}>
                    <td>{r.exam_title}</td>
                    <td>{r.score !== null ? `${r.score}%` : '—'}</td>
                    <td>
                      <span className="sp-badge sp-badge--approved">
                        {r.status}
                      </span>
                    </td>
                    <td>
                      {r.published_at
                        ? new Date(r.published_at).toLocaleDateString()
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
