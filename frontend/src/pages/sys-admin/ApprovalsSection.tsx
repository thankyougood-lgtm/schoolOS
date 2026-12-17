import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../lib/useAuth';
import {
  loadAllUsers,
  saveAllUsers,
  type User,
} from '../../data/auth';
import { logAudit } from '../../data/superAdmin';

export default function ApprovalsSection() {
  const { user: currentUser } = useAuth();
  const [pending, setPending] = useState<User[]>(() =>
    loadAllUsers().filter((u) => u.accountStatus === 'pending'),
  );
  const [rejectTarget, setRejectTarget] = useState<User | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function refresh() {
    setPending(loadAllUsers().filter((u) => u.accountStatus === 'pending'));
  }

  function approve(u: User) {
    const all = loadAllUsers();
    saveAllUsers(
      all.map((x) =>
        x.id === u.id ? { ...x, accountStatus: 'active' as const } : x,
      ),
    );
    if (currentUser) {
      logAudit(currentUser, 'user.approve', 'user', u.id, {
        name: u.name,
        email: u.email,
        role: u.role,
      });
    }
    refresh();
    setNotice(`Approved ${u.name}.`);
    setTimeout(() => setNotice(null), 3000);
  }

  function confirmReject() {
    if (!rejectTarget) return;
    const all = loadAllUsers();
    saveAllUsers(all.filter((x) => x.id !== rejectTarget.id));
    if (currentUser) {
      logAudit(currentUser, 'user.reject', 'user', rejectTarget.id, {
        name: rejectTarget.name,
        email: rejectTarget.email,
      });
    }
    setRejectTarget(null);
    refresh();
  }

  return (
    <div className="sys-section">
      <div className="sys-section-head">
        <h2>Pending Approvals</h2>
      </div>

      {notice && <div className="sys-note" role="status">{notice}</div>}

      {pending.length === 0 ? (
        <Card>
          <p className="sys-empty">No pending registrations.</p>
        </Card>
      ) : (
        <Card>
          <div className="sys-table-wrap">
            <table className="sys-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Requested</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((u) => (
                  <tr key={u.id}>
                    <td>{u.name}</td>
                    <td>{u.email}</td>
                    <td>
                      {u.role}
                      {u.subject ? ` · ${u.subject}` : ''}
                    </td>
                    <td style={{ fontSize: 12 }}>
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      <div className="sys-row-actions">
                        <Button size="sm" onClick={() => approve(u)}>Approve</Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setRejectTarget(u)}
                        >
                          Reject
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title="Reject registration?"
      >
        {rejectTarget && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              <strong>{rejectTarget.name}</strong> ({rejectTarget.email}) will
              be permanently removed.
            </p>
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setRejectTarget(null)}>
                Cancel
              </Button>
              <Button onClick={confirmReject}>Reject</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
