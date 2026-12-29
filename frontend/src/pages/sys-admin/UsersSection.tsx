import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../lib/useAuth';
import {
  apiFetch,
  createAdminUser,
  resetUserPassword,
  type ApiUser,
} from '../../lib/authApi';
import type { Role } from '../../data/auth';

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: 'student', label: 'Student' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'super-admin', label: 'SuperAdmin' },
  { value: 'sys-admin', label: 'SysAdmin' },
];

const STATUS_OPTIONS: { value: ApiUser['status']; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'pending', label: 'Pending' },
  { value: 'disabled', label: 'Disabled' },
];

const ROLE_LABELS: Record<ApiUser['role'], string> = {
  student: 'Student',
  teacher: 'Teacher',
  super_admin: 'SuperAdmin',
  system_admin: 'SysAdmin',
};

function toApiRole(role: Role): ApiUser['role'] {
  if (role === 'super-admin') return 'super_admin';
  if (role === 'sys-admin') return 'system_admin';
  return role;
}

function displayName(user: ApiUser): string {
  return user.full_name || user.email.split('@')[0];
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: { message?: string };
    };
    if (body.error?.message) return body.error.message;
  } catch {
    // Keep the generic message when the body is not JSON.
  }
  return `Request failed (${response.status})`;
}

export default function UsersSection() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<'' | Role>('');
  const [statusFilter, setStatusFilter] = useState<'' | ApiUser['status']>('');
  const [showNew, setShowNew] = useState(false);
  const [resetTarget, setResetTarget] = useState<{ user: ApiUser; password: string } | null>(
    null,
  );
  const [disableTarget, setDisableTarget] = useState<ApiUser | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<Role>('teacher');
  const [formError, setFormError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch('/admin/users');
      if (!response.ok) throw new Error(await errorMessage(response));
      setUsers((await response.json()) as ApiUser[]);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function flash(message: string) {
    setNotice(message);
    setTimeout(() => setNotice(null), 3000);
  }

  const filtered = users.filter(
    (u) =>
      (!roleFilter || u.role === toApiRole(roleFilter)) &&
      (!statusFilter || u.status === statusFilter),
  );

  function openNewAccount() {
    setNewName('');
    setNewEmail('');
    setNewPhone('');
    setNewRole('teacher');
    setFormError(null);
    setShowNew(true);
  }

  async function createAccount() {
    setFormError(null);
    if (newName.trim().length < 2) {
      setFormError('Name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (!/^[+\d][\d\s\-()]{6,}$/.test(newPhone.trim())) {
      setFormError('Enter a valid phone number (digits, spaces, +, -).');
      return;
    }

    setBusy(true);
    try {
      const created = await createAdminUser({
        email: newEmail,
        fullName: newName,
        phone: newPhone,
        role: newRole,
      });
      setShowNew(false);
      setResetTarget({ user: created.user, password: created.password });
      await refresh();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not create the account.');
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(u: ApiUser) {
    setBusy(true);
    try {
      const password = await resetUserPassword(u.id);
      setResetTarget({ user: u, password });
    } catch (error) {
      flash(error instanceof Error ? error.message : 'Could not reset the password.');
    } finally {
      setBusy(false);
    }
  }

  async function setAccountStatus(u: ApiUser, action: 'disable' | 'enable') {
    setBusy(true);
    try {
      const response = await apiFetch(`/admin/users/${u.id}/${action}`, { method: 'POST' });
      if (!response.ok) throw new Error(await errorMessage(response));
      flash(`${action === 'disable' ? 'Disabled' : 'Enabled'} ${displayName(u)}.`);
      await refresh();
    } catch (error) {
      flash(error instanceof Error ? error.message : 'Could not change the account.');
    } finally {
      setBusy(false);
      setDisableTarget(null);
    }
  }

  return (
    <div className="sys-section">
      <div className="sys-section-head">
        <h2>Users</h2>
        <div className="sys-head-actions">
          <select
            className="form-input"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as Role | '')}
            aria-label="Filter by role"
          >
            <option value="">All roles</option>
            {ROLE_OPTIONS.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
          <select
            className="form-input"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ApiUser['status'] | '')}
            aria-label="Filter by status"
          >
            <option value="">All status</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <Button size="sm" onClick={openNewAccount}>+ New Account</Button>
        </div>
      </div>

      <div className="sys-note">
        <strong>Email must be unique.</strong> Names can be the same.
        SysAdmin manages auth and accounts only — no access to exams, answers,
        or results.
      </div>

      {notice && <div className="sys-note" role="status">{notice}</div>}
      {loadError && <div className="sys-error" role="alert">{loadError}</div>}

      {loading && users.length === 0 ? (
        <Card><p className="sys-empty">Loading users…</p></Card>
      ) : filtered.length === 0 ? (
        <Card><p className="sys-empty">No users match the filter.</p></Card>
      ) : (
        <Card>
          <div className="sys-table-wrap">
            <table className="sys-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => (
                  <tr key={u.id}>
                    <td>{displayName(u)}</td>
                    <td>{u.email}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                      {u.phone || '—'}
                    </td>
                    <td>{ROLE_LABELS[u.role]}</td>
                    <td>
                      <span className={`sys-badge sys-badge--${u.status}`}>
                        {u.status}
                      </span>
                    </td>
                    <td>
                      <div className="sys-row-actions">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => resetPassword(u)}
                        >
                          Reset Password
                        </Button>
                        {u.status === 'active' && u.id !== currentUser?.id && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => setDisableTarget(u)}
                          >
                            Disable
                          </Button>
                        )}
                        {u.status === 'disabled' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => setAccountStatus(u, 'enable')}
                          >
                            Enable
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* New Account modal */}
      <Modal open={showNew} onClose={() => setShowNew(false)} title="Create new account">
        <div className="form-field">
          <label htmlFor="nu-name">Full name</label>
          <input
            id="nu-name"
            className="form-input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Hana Tesfaye"
          />
        </div>
        <div className="form-field">
          <label htmlFor="nu-email">Email (must be unique)</label>
          <input
            id="nu-email"
            type="email"
            className="form-input"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="user@schoolos.edu"
          />
        </div>
        <div className="form-field">
          <label htmlFor="nu-phone">Phone</label>
          <input
            id="nu-phone"
            type="tel"
            className="form-input"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="+251 911 234 567"
          />
        </div>
        <div className="form-field">
          <label htmlFor="nu-role">Role</label>
          <select
            id="nu-role"
            className="form-input"
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as Role)}
          >
            {ROLE_OPTIONS.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
        </div>
        {formError && <div className="sys-error" role="alert">{formError}</div>}
        <div className="form-hint">
          The server makes a temporary password and shows it once. Share it
          with the user via a secure channel.
        </div>
        <div className="form-actions">
          <Button variant="ghost" onClick={() => setShowNew(false)}>Cancel</Button>
          <Button onClick={createAccount} disabled={busy}>Create</Button>
        </div>
      </Modal>

      {/* Password reveal modal */}
      <Modal
        open={!!resetTarget}
        onClose={() => setResetTarget(null)}
        title="Temporary password"
      >
        {resetTarget && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              Share this password with <strong>{displayName(resetTarget.user)}</strong>{' '}
              ({resetTarget.user.email}). It will not be shown again.
            </p>
            <div className="sys-pin-display">{resetTarget.password}</div>
            <div className="form-actions">
              <Button onClick={() => setResetTarget(null)}>I&rsquo;ve copied it</Button>
            </div>
          </>
        )}
      </Modal>

      {/* Disable confirm */}
      <Modal
        open={!!disableTarget}
        onClose={() => setDisableTarget(null)}
        title="Disable account?"
      >
        {disableTarget && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              <strong>{displayName(disableTarget)}</strong> ({disableTarget.email}) will
              not be able to sign in until re-enabled.
            </p>
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setDisableTarget(null)}>Cancel</Button>
              <Button
                disabled={busy}
                onClick={() => setAccountStatus(disableTarget, 'disable')}
              >
                Disable
              </Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
