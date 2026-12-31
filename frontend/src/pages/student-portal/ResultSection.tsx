import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useFetch } from '../../lib/api';
import { apiJson } from '../../lib/authApi';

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
  const [disputeFor, setDisputeFor] = useState<ApiResult | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [disputeError, setDisputeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submitDispute() {
    if (!disputeFor) return;
    if (body.trim().length < 3) {
      setDisputeError('Describe the problem in at least 3 characters.');
      return;
    }
    setBusy(true);
    setDisputeError(null);
    try {
      await apiJson('/disputes', {
        method: 'POST',
        body: JSON.stringify({ attempt_id: disputeFor.attempt_id, body: body.trim() }),
      });
      setDisputeFor(null);
      setBody('');
      setNotice('Dispute sent to your teacher.');
    } catch (err) {
      setDisputeError(err instanceof Error ? err.message : 'Could not open the dispute.');
    } finally {
      setBusy(false);
    }
  }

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

      {notice && <div className="sp-success" role="status">{notice}</div>}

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
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.attempt_id}>
                    <td>{r.exam_title}</td>
                    <td>{r.score !== null ? `${r.score} pts` : '—'}</td>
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
                    <td>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDisputeFor(r);
                          setBody('');
                          setDisputeError(null);
                        }}
                      >
                        Dispute
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={!!disputeFor} onClose={() => setDisputeFor(null)} title="Open a dispute">
        {disputeFor && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              {disputeFor.exam_title}
            </p>
            <div className="form-field">
              <label htmlFor="dispute-body">What is the problem?</label>
              <textarea
                id="dispute-body"
                className="form-input"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </div>
            {disputeError && <div className="sp-error" role="alert">{disputeError}</div>}
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setDisputeFor(null)}>Cancel</Button>
              <Button onClick={() => void submitDispute()} disabled={busy}>
                {busy ? 'Sending…' : 'Send dispute'}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
