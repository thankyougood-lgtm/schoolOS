import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../lib/useAuth';
import {
  loadAllUsers,
  saveAllUsers,
  findUserByEmailOrPhone,
  DEMO_PASSWORD,
  type User,
  type Role,
  type AccountStatus,
} from '../../data/auth';
import { logAudit } from '../../data/superAdmin';

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: 'student', label: 'Student' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'super-admin', label: 'SuperAdmin' },
  { value: 'sys-admin', label: 'SysAdmin' },
];

const STATUS_OPTIONS: { value: AccountStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'pending', label: 'Pending' },
  { value: 'disabled', label: 'Disabled' },
];

export default function UsersSection() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>(() => loadAllUsers());
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [resetTarget, setResetTarget] = useState<{ user: User; password: string } | null>(null);
  const [disableTarget, setDisableTarget] = useState<User | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<Role>('teacher');
  const [newSubject, setNewSubject] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  function refresh() { setUsers(loadAllUsers()); }

  const filtered = users.filter(
    (u) =>
      (!roleFilter || u.role === roleFilter) &&
      (!statusFilter || u.accountStatus === statusFilter),
  );

  function openNewAccount() {
    setNewName('');
    setNewEmail('');
    setNewPhone('');
    setNewRole('teacher');
    setNewSubject('');
    setFormError(null);
    setShowNew(true);
  }

  function createAccount() {
    setFormError(null);
    if (newName.trim().length < 2) { setFormError('Name must be at least 2 characters.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (!/^[+\d][\d\s\-()]{6,}$/.test(newPhone.trim())) {
      setFormError('Enter a valid phone number (digits, spaces, +, -).');
      return;
    }

    const dup = findUserByEmailOrPhone(newEmail, newPhone);
    if (dup.byEmail) {
      setFormError(
        `Email "${newEmail.trim()}" is already used by ${dup.byEmail.name}.`,
      );
      return;
    }
    if (dup.byPhone) {
      setFormError(
        `Phone "${newPhone.trim()}" is already used by ${dup.byPhone.name}.`,
      );
      return;
    }

    const prefix =
      newRole === 'teacher' ? 'T' :
      newRole === 'student' ? 'STU' :
      newRole === 'super-admin' ? 'SA' : 'SY';
    const suffix =
      Date.now().toString().slice(-4) +
      Math.random().toString(36).slice(2, 4).toUpperCase();
    const newUser: User = {
      id: `${prefix}-${suffix}`,
      name: newName.trim(),
      email: newEmail.trim(),
      phone: newPhone.trim(),
      role: newRole,
      subject: newRole === 'teacher' && newSubject.trim() ? newSubject.trim() : undefined,
      accountStatus: 'active',
      createdAt: new Date().toISOString(),
    };
    saveAllUsers([newUser, ...loadAllUsers()]);
    if (currentUser) {
      logAudit(currentUser, 'user.create', 'user', newUser.id, {
        name: newUser.name,
        email: newUser.email,
        phone: newUser.phone,
        role: newUser.role,
      });
    }
    refresh();
    setShowNew(false);
    setResetTarget({ user: newUser, password: DEMO_PASSWORD });
  }

  function resetPassword(u: User) {
    if (currentUser) {
      logAudit(currentUser, 'user.resetPassword', 'user', u.id, {
        name: u.name,
        email: u.email,
      });
    }
    setResetTarget({ user: u, password: DEMO_PASSWORD });
  }

  function disableUser(u: User) {
    saveAllUsers(
      loadAllUsers().map((x) =>
        x.id === u.id ? { ...x, accountStatus: 'disabled' as const } : x,
      ),
    );
    if (currentUser) {
      logAudit(currentUser, 'user.disable', 'user', u.id, {
        name: u.name,
        email: u.email,
      });
    }
    refresh();
    setDisableTarget(null);
    setNotice(`Disabled ${u.name}.`);
    setTimeout(() => setNotice(null), 3000);
  }

  function enableUser(u: User) {
    saveAllUsers(
      loadAllUsers().map((x) =>
        x.id === u.id ? { ...x, accountStatus: 'active' as const } : x,
      ),
    );
    if (currentUser) {
      logAudit(currentUser, 'user.enable', 'user', u.id, {
        name: u.name,
        email: u.email,
      });
    }
    refresh();
    setNotice(`Enabled ${u.name}.`);
    setTimeout(() => setNotice(null), 3000);
  }

  return (
    <div className="sys-section">
      <div className="sys-section-head">
        <h2>Users</h2>
        <div className="sys-head-actions">
          <select
            className="form-input"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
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
            onChange={(e) => setStatusFilter(e.target.value)}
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
        <strong>Email and phone must be unique.</strong> Names can be the same.
        SysAdmin manages auth and accounts only — no access to exams, answers,
        or results.
      </div>

      {notice && <div className="sys-note" role="status">{notice}</div>}

      {filtered.length === 0 ? (
        <Card><p className="sys-empty">No users match the filter.</p></Card>
      ) : (
        <Card>
          <div className="sys-table-wrap">
            <table className="sys-table">
              <thead>
                <tr>
                  <th>ID</th>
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
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{u.id}</td>
                    <td>{u.name}</td>
                    <td>{u.email}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                      {u.phone || '—'}
                    </td>
                    <td>
                      {u.role}
                      {u.subject ? ` · ${u.subject}` : ''}
                    </td>
                    <td>
                      <span className={`sys-badge sys-badge--${u.accountStatus}`}>
                        {u.accountStatus}
                      </span>
                    </td>
                    <td>
                      <div className="sys-row-actions">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => resetPassword(u)}
                        >
                          Reset Password
                        </Button>
                        {u.accountStatus === 'active' && u.id !== currentUser?.id && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDisableTarget(u)}
                          >
                            Disable
                          </Button>
                        )}
                        {u.accountStatus === 'disabled' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => enableUser(u)}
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
          <label htmlFor="nu-phone">Phone (must be unique)</label>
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
        {newRole === 'teacher' && (
          <div className="form-field">
            <label htmlFor="nu-subject">Subject (optional)</label>
            <input
              id="nu-subject"
              className="form-input"
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder="e.g. Mathematics"
            />
          </div>
        )}
        {formError && <div className="sys-error" role="alert">{formError}</div>}
        <div className="form-hint">
          A temporary password will be shown after creation. Share it with
          the user via a secure channel.
        </div>
        <div className="form-actions">
          <Button variant="ghost" onClick={() => setShowNew(false)}>Cancel</Button>
          <Button onClick={createAccount}>Create</Button>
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
              Share this password with <strong>{resetTarget.user.name}</strong>{' '}
              ({resetTarget.user.email}). It will not be shown again.
            </p>
            <div className="sys-pin-display">{resetTarget.password}</div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
              Demo: password is always <code>{DEMO_PASSWORD}</code>. Real backend
              generates a random one.
            </p>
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
              <strong>{disableTarget.name}</strong> ({disableTarget.email}) will
              not be able to sign in until re-enabled.
            </p>
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setDisableTarget(null)}>Cancel</Button>
              <Button onClick={() => disableUser(disableTarget)}>Disable</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
