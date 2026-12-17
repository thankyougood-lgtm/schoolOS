import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../lib/useAuth';
import {
  loadDisputes,
  saveDisputes,
  logAudit,
  type Dispute,
} from '../../data/superAdmin';

export default function DisputesSection() {
  const { user } = useAuth();
  const [disputes, setDisputes] = useState<Dispute[]>(() => loadDisputes());
  const [resolving, setResolving] = useState<Dispute | null>(null);
  const [resolution, setResolution] = useState('');

  function resolve() {
    if (!resolving || !user) return;
    if (resolution.trim().length < 3) {
      return;
    }
    const next = disputes.map((d) =>
      d.id === resolving.id
        ? { ...d, status: 'resolved' as const, resolution: resolution.trim() }
        : d,
    );
    setDisputes(next);
    saveDisputes(next);
    logAudit(user, 'dispute.resolve', 'dispute', resolving.id, {
      examTitle: resolving.examTitle,
      studentName: resolving.studentName,
    });
    setResolving(null);
    setResolution('');
  }

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>Disputes</h2>
      </div>

      {disputes.length === 0 ? (
        <Card>
          <p className="sa-empty">No disputes yet.</p>
        </Card>
      ) : (
        <Card>
          <ul className="sa-list">
            {disputes.map((d) => (
              <li key={d.id} className="sa-list-item">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="sa-list-title">
                    {d.examTitle}
                    {d.questionNumber !== null && ` — Q${d.questionNumber}`}
                  </div>
                  <div className="sa-list-meta">
                    {d.studentName} ({d.studentId}) ·{' '}
                    {new Date(d.createdAt).toLocaleString()}
                  </div>
                  <div style={{ marginTop: 6, fontSize: 13 }}>{d.message}</div>
                  {d.resolution && (
                    <div
                      className="sa-list-meta"
                      style={{ marginTop: 6, fontStyle: 'italic' }}
                    >
                      Resolution: {d.resolution}
                    </div>
                  )}
                </div>
                <div className="sa-row-actions">
                  <span className={`sa-badge sa-badge--${d.status}`}>
                    {d.status}
                  </span>
                  {d.status === 'open' && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setResolving(d);
                        setResolution('');
                      }}
                    >
                      Resolve
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Modal
        open={!!resolving}
        onClose={() => setResolving(null)}
        title="Resolve dispute"
      >
        {resolving && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              {resolving.studentName} — {resolving.examTitle}
              {resolving.questionNumber !== null &&
                ` (Q${resolving.questionNumber})`}
            </p>
            <p style={{ fontStyle: 'italic', fontSize: 13 }}>{resolving.message}</p>
            <div className="form-field">
              <label htmlFor="res-text">Resolution note</label>
              <textarea
                id="res-text"
                className="form-input"
                rows={3}
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                placeholder="Describe how the dispute was resolved…"
              />
            </div>
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setResolving(null)}>
                Cancel
              </Button>
              <Button onClick={resolve}>Mark Resolved</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
