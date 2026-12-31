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

export default function DisputeSection() {
  const [disputes, setDisputes] = useState<ApiDispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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

  async function sendReply(disputeId: string) {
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
      setError(err instanceof Error ? err.message : 'Could not send the message.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="sp-loading">Loading disputes…</div>;
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Dispute</h2>
        <div className="sp-head-actions">
          <Button variant="ghost" size="sm" onClick={() => void load()}>Refresh</Button>
        </div>
      </div>

      {error && <div className="sp-error" role="alert">{error}</div>}

      {disputes.length === 0 ? (
        <Card>
          <p className="sp-empty">
            No disputes yet. Open one from a published result on the Result page.
          </p>
        </Card>
      ) : (
        disputes.map((d) => (
          <Card key={d.id}>
            <div className="oe-card-head">
              <div>
                <div className="sp-list-title">
                  {d.question_id ? `Question ${d.question_id}` : 'Exam dispute'}
                </div>
              </div>
              <span className={`sp-badge sp-badge--${d.status}`}>{d.status}</span>
            </div>

            <ul className="sp-list" style={{ marginTop: 8 }}>
              {d.thread.map((m, i) => (
                <li key={i} className="sp-list-item" style={{ display: 'block' }}>
                  <div className="sp-list-meta">
                    {m.role} · {new Date(m.created_at).toLocaleString()}
                  </div>
                  <div>{m.body}</div>
                </li>
              ))}
            </ul>

            {d.status === 'open' ? (
              replyFor === d.id ? (
                <div style={{ marginTop: 10 }}>
                  <div className="form-field">
                    <label htmlFor={`reply-${d.id}`}>Reply</label>
                    <textarea
                      id={`reply-${d.id}`}
                      className="form-input"
                      rows={2}
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                    />
                  </div>
                  <div className="sp-form-actions" style={{ marginTop: 8 }}>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setReplyFor(null);
                        setReply('');
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => void sendReply(d.id)}
                      disabled={busy}
                    >
                      {busy ? 'Sending…' : 'Send'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="oe-actions" style={{ marginTop: 8 }}>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setReplyFor(d.id);
                      setReply('');
                    }}
                  >
                    Reply
                  </Button>
                </div>
              )
            ) : (
              <div className="sp-list-meta" style={{ marginTop: 8 }}>
                This thread is resolved and locked.
              </div>
            )}
          </Card>
        ))
      )}
    </div>
  );
}
