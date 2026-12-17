import { Card } from '../../components/ui/Card';
import { loadAuditLog, ACTION_LABELS } from '../../data/superAdmin';

export default function AuditLogSection() {
  const events = loadAuditLog();

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>Audit Log</h2>
      </div>

      <div className="sa-note">
        Append-only record of every admin and override action. Newest first.
      </div>

      {events.length === 0 ? (
        <Card>
          <p className="sa-empty">No audit events yet.</p>
        </Card>
      ) : (
        <Card>
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => {
                  const meta = ev.metadata as Record<string, string | number>;
                  let targetDisplay = ev.targetId;
                  if (meta.examTitle) targetDisplay = String(meta.examTitle);
                  else if (meta.name) {
                    targetDisplay =
                      String(meta.name) +
                      (meta.email ? ` (${meta.email})` : '');
                  }
                  return (
                    <tr key={ev.id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {new Date(ev.createdAt).toLocaleString()}
                      </td>
                      <td>{ev.actorName}</td>
                      <td>{ACTION_LABELS[ev.action] ?? ev.action}</td>
                      <td>
                        {targetDisplay}
                        {meta.minutes && (
                          <div className="sa-list-meta">
                            +{meta.minutes} min
                            {meta.reason ? ` — ${meta.reason}` : ''}
                          </div>
                        )}
                        {meta.role && (
                          <div className="sa-list-meta">role: {String(meta.role)}</div>
                        )}
                      </td>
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
