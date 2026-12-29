import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useFetch } from '../../lib/api';

interface DisputeMessage {
  author_id: string;
  role: string;
  body: string;
  created_at: string;
}

interface ApiDispute {
  id: string;
  attempt_id: string;
  question_id: string | null;
  student_id: string;
  status: 'open' | 'resolved';
  thread: DisputeMessage[];
}

export default function DisputeSection() {
  const { data, error, loading, retry } = useFetch<ApiDispute[]>('/disputes');

  if (loading) {
    return <div className="sp-loading">Loading disputes…</div>;
  }

  if (error || !data) {
    return (
      <div className="sp-section">
        <div className="sp-section-head">
          <h2>Dispute</h2>
          <div className="sp-head-actions">
            <Button variant="ghost" size="sm" onClick={retry}>
              Retry
            </Button>
          </div>
        </div>
        <Card>
          <p className="sp-empty">{error ?? 'Could not load disputes.'}</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Dispute</h2>
      </div>

      {data.length === 0 ? (
        <Card>
          <p className="sp-empty">No disputes yet.</p>
        </Card>
      ) : (
        <Card>
          <ul className="sp-list">
            {data.map((d) => {
              const last = d.thread[d.thread.length - 1];
              return (
                <li key={d.id} className="sp-list-item">
                  <div>
                    <div className="sp-list-title">
                      {d.question_id ? `Question ${d.question_id}` : 'Exam dispute'}
                    </div>
                    {last && <div className="sp-list-meta">{last.body}</div>}
                    {last && (
                      <div className="sp-list-meta">
                        {new Date(last.created_at).toLocaleString()}
                      </div>
                    )}
                  </div>
                  <span className={`sp-badge sp-badge--${d.status}`}>
                    {d.status}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
