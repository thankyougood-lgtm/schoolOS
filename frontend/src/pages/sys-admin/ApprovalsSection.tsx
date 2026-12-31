import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { apiFetch } from '../../lib/authApi';

interface PendingAdmin {
  id: string;
  email: string;
  role: 'super_admin' | 'system_admin';
  status: string;
  created_at: string;
}

interface ApiUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  status: string;
  created_at: string;
}

export default function ApprovalsSection() {
  const [admins, setAdmins] = useState<PendingAdmin[]>([]);
  const [pendingAccounts, setPendingAccounts] = useState<ApiUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/admin/admins/pending');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setAdmins((await res.json()) as PendingAdmin[]);
      setError(null);
    } catch {
      setError('Could not load admin verification requests.');
    }
    try {
      const res = await apiFetch('/admin/users?status=pending');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setPendingAccounts((await res.json()) as ApiUser[]);
    } catch {
      /* keep existing list */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function verifyAdmin(id: string, action: 'approve' | 'reject') {
    setBusyId(id);
    let message: string;
    try {
      const res = await apiFetch(`/admin/admins/${id}/${action}`, { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      message = action === 'approve' ? 'Admin account verified.' : 'Admin registration rejected.';
    } catch {
      message = 'Could not update the admin account.';
    }
    await load();
    setBusyId(null);
    setNotice(message);
    setTimeout(() => setNotice(null), 4000);
  }

  return (
    <div className="sys-section">
      <div className="sys-section-head">
        <h2>Approvals</h2>
      </div>

      {notice && <div className="sys-note" role="status">{notice}</div>}
      {error && <div className="sys-error" role="alert">{error}</div>}

      <div className="sys-section-head" style={{ marginTop: 4 }}>
        <h2 style={{ fontSize: 15 }}>Admin Verification Requests</h2>
      </div>
      {admins.length === 0 ? (
        <Card><p className="sys-empty">No admin accounts are waiting for verification.</p></Card>
      ) : (
        <Card>
          <div className="sys-table-wrap">
            <table className="sys-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Registered</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {admins.map((u) => (
                  <tr key={u.id}>
                    <td>{u.email}</td>
                    <td>{u.role === 'super_admin' ? 'SuperAdmin' : 'SysAdmin'}</td>
                    <td style={{ fontSize: 12 }}>{new Date(u.created_at).toLocaleDateString()}</td>
                    <td>
                      <div className="sys-row-actions">
                        <Button
                          size="sm"
                          disabled={busyId === u.id}
                          onClick={() => void verifyAdmin(u.id, 'approve')}
                        >
                          Verify
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busyId === u.id}
                          onClick={() => void verifyAdmin(u.id, 'reject')}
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

      <div className="sys-section-head" style={{ marginTop: 8 }}>
        <h2 style={{ fontSize: 15 }}>Pending Accounts</h2>
      </div>
      <div className="sys-note">
        Student accounts activate at sign-up. Teacher sign-ups are approved by a SuperAdmin.
        This list is read-only here.
      </div>
      {pendingAccounts.length === 0 ? (
        <Card><p className="sys-empty">No pending accounts.</p></Card>
      ) : (
        <Card>
          <div className="sys-table-wrap">
            <table className="sys-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {pendingAccounts.map((u) => (
                  <tr key={u.id}>
                    <td>{u.full_name || '—'}</td>
                    <td>{u.email}</td>
                    <td>{u.role}</td>
                    <td><span className="sys-badge sys-badge--pending">{u.status}</span></td>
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
