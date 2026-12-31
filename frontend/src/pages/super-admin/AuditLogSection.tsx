import { useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { apiJson } from '../../lib/authApi';
import { useAuth } from '../../lib/useAuth';

interface ApiAuditEvent {
  id: string;
  actor_id: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

const ACTION_LABELS: Record<string, string> = {
  'exam.scheduled': 'Scheduled exam',
  'exam.armed': 'Armed exam',
  'exam.live': 'Started exam',
  'exam.ended': 'Ended exam',
  'exam.force_submitted_attempts': 'Force-submitted attempts',
  'exam.extended': 'Extended exam time',
  'exam.review': 'Moved exam to review',
  'exam.published': 'Published results',
  'exam.archived': 'Archived exam',
  'exam.created': 'Created exam',
  'exam.updated': 'Updated exam',
  'exam.deleted': 'Deleted exam',
  'exam_code.issued': 'Issued exam code',
  'exam_code.viewed': 'Viewed exam code',
  'reentry_code.rotated': 'Rotated re-entry code',
  'reentry_code.viewed': 'Viewed re-entry code',
  'reentry.failed': 'Failed re-entry attempt',
  'reentry.success': 'Re-entry succeeded',
  'question.corrected': 'Corrected question answer key',
  'question.created': 'Created question',
  'question.deleted': 'Deleted question',
  'course.created': 'Created course',
  'course.updated': 'Updated course',
  'dispute.resolved': 'Resolved dispute',
  'attempt.started': 'Student started attempt',
  'attempt.away': 'Student left exam',
  'attempt.concurrent_session': 'Blocked concurrent session',
  'teacher.approved': 'Approved teacher',
  'admin.approved': 'Approved admin',
  'admin.rejected': 'Rejected admin',
  'user.created': 'Created user',
  'account.disabled': 'Disabled account',
  'account.enabled': 'Enabled account',
  'user.password_reset': 'Reset password',
  'platform_code.rotated': 'Rotated platform code',
  'platform.locked': 'Locked platform',
  'platform.unlocked': 'Unlocked platform',
};

export default function AuditLogSection() {
  const { user } = useAuth();
  const [events, setEvents] = useState<ApiAuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canView = user?.role === 'super-admin';

  useEffect(() => {
    if (!canView) {
      setLoading(false);
      return;
    }
    let active = true;
    (async () => {
      try {
        const data = await apiJson<ApiAuditEvent[]>('/admin/audit?limit=200');
        if (active) setEvents(data);
      } catch {
        if (active) setError('Could not load the audit log.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [canView]);

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>Audit Log</h2>
      </div>

      <div className="sa-note">
        Append-only record of every admin and override action. Newest first.
      </div>

      {!canView ? (
        <Card>
          <p className="sa-empty">
            The platform-wide audit log is visible to SuperAdmin only.
          </p>
        </Card>
      ) : error ? (
        <Card><p className="sa-empty">{error}</p></Card>
      ) : loading ? (
        <Card><p className="sa-empty">Loading audit events…</p></Card>
      ) : events.length === 0 ? (
        <Card><p className="sa-empty">No audit events yet.</p></Card>
      ) : (
        <Card>
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => {
                  const meta = ev.metadata as Record<string, unknown>;
                  const details = Object.entries(meta)
                    .filter(([, v]) => v !== null && v !== undefined && v !== '')
                    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
                    .join(', ');
                  return (
                    <tr key={ev.id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {new Date(ev.created_at).toLocaleString()}
                      </td>
                      <td>{ACTION_LABELS[ev.action] ?? ev.action}</td>
                      <td>{ev.target_type}</td>
                      <td style={{ fontSize: 12 }}>{details || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
