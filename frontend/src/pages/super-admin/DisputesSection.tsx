import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { apiJson } from '../../lib/authApi';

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

export default function DisputesSection() {
  const [disputes, setDisputes] = useState<ApiDispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDisputes(await apiJson<ApiDispute[]>('/disputes'));
    } catch {
      setError('Could not load disputes from the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendMessage(disputeId: string) {
    if (reply.trim().length < 1) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiJson<ApiDispute>(`/disputes/${disputeId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: reply.trim() }),
      });
      setDisputes((cur) => cur.map((d) => (d.id === disputeId ? updated : d)));
      setReply('');
      setReplyFor(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the reply.');
    } finally {
      setBusy(false);
    }
  }

  async function resolveDispute(d: ApiDispute) {
    setBusy(true);
    setError(null);
    try {
      if (replyFor === d.id && reply.trim().length > 0) {
        await apiJson(`/disputes/${d.id}/messages`, {
          method: 'POST',
          body: JSON.stringify({ body: reply.trim() }),
        });
      }
      const updated = await apiJson<ApiDispute>(`/disputes/${d.id}/resolve`, { method: 'POST' });
      setDisputes((cur) => cur.map((x) => (x.id === d.id ? updated : x)));
      setReply('');
      setReplyFor(null);
      setNotice('Dispute marked resolved and locked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resolve the dispute.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>Disputes</h2>
        <div className="sa-row-actions">
          <Button size="sm" variant="ghost" onClick={() => void load()}>Refresh</Button>
        </div>
      </div>

      {notice && <div className="sa-note" role="status">{notice}</div>}
      {error && <div className="sa-note" role="alert">{error}</div>}

      {loading ? (
        <Card><p className="sa-empty">Loading disputes…</p></Card>
      ) : disputes.length === 0 ? (
        <Card><p className="sa-empty">No disputes yet.</p></Card>
      ) : (
        disputes.map((d) => (
          <Card key={d.id}>
            <div className="sa-list-item" style={{ display: 'block' }}>
              <div className="sa-list-title">
                {d.question_id ? `Question ${d.question_id}` : 'Exam dispute'}
              </div>
              <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0' }}>
                {d.thread.map((m, i) => (
                  <li key={i} style={{ padding: '4px 0' }}>
                    <div className="sa-list-meta">
                      {m.role} · {new Date(m.created_at).toLocaleString()}
                    </div>
                    <div>{m.body}</div>
                  </li>
                ))}
              </ul>
              <div className="sa-row-actions" style={{ marginTop: 8 }}>
                <span className={`sa-badge sa-badge--${d.status}`}>{d.status}</span>
                {d.status === 'open' && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setReplyFor(replyFor === d.id ? null : d.id);
                        setReply('');
                      }}
                    >
                      {replyFor === d.id ? 'Close reply' : 'Reply'}
                    </Button>
                    <Button size="sm" onClick={() => void resolveDispute(d)} disabled={busy}>
                      Resolve & lock
                    </Button>
                  </>
                )}
              </div>
              {d.status === 'open' && replyFor === d.id && (
                <div style={{ marginTop: 10 }}>
                  <div className="form-field">
                    <label htmlFor={`sa-reply-${d.id}`}>Reply</label>
                    <textarea
                      id={`sa-reply-${d.id}`}
                      className="form-input"
                      rows={2}
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                    />
                  </div>
                  <div className="form-actions">
                    <Button
                      size="sm"
                      onClick={() => void sendMessage(d.id)}
                      disabled={busy}
                    >
                      Send reply
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
