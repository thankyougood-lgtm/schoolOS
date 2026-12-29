import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../lib/useAuth';
import {
  loadAllUsers,
  saveAllUsers,
  type User,
} from '../../data/auth';
import {
  loadRequests,
  updateRequest,
  generateStudentId,
  generateAdminId,
  type RegistrationRequest,
} from '../../data/registrationRequests';
import {
  generateCourseId,
  addCourse,
  loadAllCourses,
  type Course,
} from '../../data/courses';
import { logAudit } from '../../data/superAdmin';
import { apiFetch } from '../../lib/authApi';

interface AdminRequest {
  id: string;
  email: string;
  role: 'super_admin' | 'system_admin';
  status: string;
  created_at: string;
}

function generateToken() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (n: number) =>
    Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `VER-${part(4)}-${part(4)}`;
}

export default function ApprovalsSection() {
  const { user: currentUser } = useAuth();
  const [pendingUsers, setPendingUsers] = useState<User[]>(() =>
    loadAllUsers().filter((u) => u.accountStatus === 'pending'),
  );
  const [allRequests, setAllRequests] = useState<RegistrationRequest[]>(() =>
    loadRequests().filter((r) => r.status === 'pending'),
  );
  const [rejectUserTarget, setRejectUserTarget] = useState<User | null>(null);
  const [approveReq, setApproveReq] = useState<RegistrationRequest | null>(null);
  const [assignedId, setAssignedId] = useState('');
  const [approveError, setApproveError] = useState<string | null>(null);
  const [rejectReqTarget, setRejectReqTarget] = useState<RegistrationRequest | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [adminRequests, setAdminRequests] = useState<AdminRequest[]>([]);
  const [adminLoadError, setAdminLoadError] = useState<string | null>(null);

  const studentReqs = allRequests.filter((r) => r.kind === 'student');

  const loadAdminRequests = useCallback(async () => {
    try {
      const res = await apiFetch('/admin/admins/pending');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setAdminRequests((await res.json()) as AdminRequest[]);
      setAdminLoadError(null);
    } catch {
      setAdminLoadError('Could not load admin verification requests from the server.');
    }
  }, []);

  useEffect(() => { void loadAdminRequests(); }, [loadAdminRequests]);

  async function verifyAdmin(id: string, action: 'approve' | 'reject') {
    let message: string;
    try {
      const res = await apiFetch(`/admin/admins/${id}/${action}`, { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      message = action === 'approve' ? 'Admin account verified.' : 'Admin registration rejected.';
    } catch {
      message = 'Could not update the admin account.';
    }
    await loadAdminRequests();
    setNotice(message);
    setTimeout(() => setNotice(null), 4000);
  }

  function refresh() {
    setPendingUsers(loadAllUsers().filter((u) => u.accountStatus === 'pending'));
    setAllRequests(loadRequests().filter((r) => r.status === 'pending'));
  }

  function existingIds(): Set<string> {
    const set = new Set<string>();
    loadAllUsers().forEach((u) => set.add(u.id.toLowerCase()));
    loadRequests().forEach((r) => { if (r.assignedId) set.add(r.assignedId.toLowerCase()); });
    return set;
  }

  function existingAdminIds(): Set<string> {
    const set = new Set<string>();
    loadAllUsers().forEach((u) => { if (u.adminId) set.add(u.adminId.toLowerCase()); });
    return set;
  }

  function approveUser(u: User) {
    const all = loadAllUsers();
    saveAllUsers(all.map((x) => x.id === u.id ? { ...x, accountStatus: 'active' as const } : x));
    if (u.role === 'student') {
      try {
        const regKey = `chschool-registration-${u.id}`;
        const raw = localStorage.getItem(regKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          parsed.status = 'approved';
          localStorage.setItem(regKey, JSON.stringify(parsed));
        }
      } catch { /* ignore */ }
    }
    if (currentUser) {
      logAudit(currentUser, 'user.approve', 'user', u.id, {
        name: u.name, email: u.email, role: u.role,
      });
    }
    refresh();
    setNotice(`Approved ${u.name}.`);
    setTimeout(() => setNotice(null), 3000);
  }

  function confirmRejectUser() {
    if (!rejectUserTarget) return;
    saveAllUsers(loadAllUsers().filter((x) => x.id !== rejectUserTarget.id));
    if (currentUser) {
      logAudit(currentUser, 'user.reject', 'user', rejectUserTarget.id, {
        name: rejectUserTarget.name, email: rejectUserTarget.email,
      });
    }
    setRejectUserTarget(null);
    refresh();
  }

  function openApproveRequest(r: RegistrationRequest) {
    setApproveReq(r);
    setApproveError(null);
    if (r.kind === 'student') {
      setAssignedId(generateStudentId(existingIds()));
    } else if (r.kind === 'teacher') {
      setAssignedId(generateAdminId('teacher', existingAdminIds()));
    } else if (r.kind === 'super-admin') {
      setAssignedId(generateAdminId('super-admin', existingAdminIds()));
    } else {
      setAssignedId(generateAdminId('sys-admin', existingAdminIds()));
    }
  }

  function handleGenerateAgain() {
    if (!approveReq) return;
    if (approveReq.kind === 'student') {
      setAssignedId(generateStudentId(existingIds()));
    } else if (approveReq.kind === 'teacher') {
      setAssignedId(generateAdminId('teacher', existingAdminIds()));
    } else if (approveReq.kind === 'super-admin') {
      setAssignedId(generateAdminId('super-admin', existingAdminIds()));
    } else {
      setAssignedId(generateAdminId('sys-admin', existingAdminIds()));
    }
    setApproveError(null);
  }

  function confirmApproveRequest() {
    if (!approveReq || !currentUser) return;
    const id = assignedId.trim();
    if (id.length < 3) {
      setApproveError('ID must be at least 3 characters.');
      return;
    }

    if (approveReq.kind === 'student') {
      const dup = loadAllUsers().find((u) => u.id.toLowerCase() === id.toLowerCase());
      if (dup) { setApproveError(`ID "${id}" is already used by ${dup.name}.`); return; }

      const newUser: User = {
        id,
        name: approveReq.fullName,
        email: approveReq.email,
        phone: approveReq.phone,
        role: 'student',
        grade: approveReq.grade,
        accountStatus: 'active',
        createdAt: new Date().toISOString(),
        authProvider: 'school-id',
      };
      saveAllUsers([newUser, ...loadAllUsers()]);

      const regKey = `chschool-registration-${id}`;
      localStorage.setItem(regKey, JSON.stringify({
        studentId: id,
        fullName: approveReq.fullName,
        email: approveReq.email,
        phone: approveReq.phone,
        dob: approveReq.dob,
        grade: approveReq.grade,
        guardianName: approveReq.guardianName,
        guardianPhone: approveReq.guardianPhone,
        verificationToken: generateToken(),
        submittedAt: approveReq.submittedAt,
        status: 'approved',
      }));

      logAudit(currentUser, 'registration.approve', 'user', id, {
        name: approveReq.fullName, email: approveReq.email, role: 'student',
        assignedStudentId: id,
      });
    } else if (approveReq.kind === 'teacher') {
      const dup = loadAllUsers().find(
        (u) => u.adminId && u.adminId.toLowerCase() === id.toLowerCase(),
      );
      if (dup) { setApproveError(`Teacher ID "${id}" is already used by ${dup.name}.`); return; }

      const prefix = 'T';
      const suffix = Date.now().toString().slice(-4) + Math.random().toString(36).slice(2, 4).toUpperCase();
      const newUser: User = {
        id: `${prefix}-${suffix}`,
        name: approveReq.fullName,
        email: approveReq.email,
        phone: approveReq.phone,
        role: 'teacher',
        subject: approveReq.courses?.[0],
        accountStatus: 'active',
        adminId: id,
        createdAt: new Date().toISOString(),
        authProvider: 'school-id',
      };
      saveAllUsers([newUser, ...loadAllUsers()]);

      // Create courses for each requested course title
      const existingCourses = loadAllCourses();
      const courseIdSet = new Set(existingCourses.map((c) => c.id.toLowerCase()));
      for (const title of approveReq.courses ?? []) {
        const newCourse: Course = {
          id: generateCourseId(courseIdSet),
          title: title.trim(),
          teacherId: newUser.id,
          createdAt: new Date().toISOString(),
        };
        courseIdSet.add(newCourse.id.toLowerCase());
        addCourse(newCourse);
        logAudit(currentUser, 'course.create', 'course', newCourse.id, {
          name: newCourse.title, teacherId: newUser.id,
        });
      }

      logAudit(currentUser, 'registration.approve', 'user', newUser.id, {
        name: approveReq.fullName, email: approveReq.email, role: 'teacher',
        adminId: id,
      });
    } else if (approveReq.kind === 'super-admin' || approveReq.kind === 'sys-admin') {
      const targetRole = approveReq.kind;
      const dup = loadAllUsers().find(
        (u) => u.adminId && u.adminId.toLowerCase() === id.toLowerCase(),
      );
      if (dup) { setApproveError(`Admin ID "${id}" is already used by ${dup.name}.`); return; }

      const prefix = targetRole === 'super-admin' ? 'SA' : 'SY';
      const suffix = Date.now().toString().slice(-4) + Math.random().toString(36).slice(2, 4).toUpperCase();
      const newUser: User = {
        id: `${prefix}-${suffix}`,
        name: approveReq.fullName,
        email: approveReq.email,
        phone: approveReq.phone,
        role: targetRole,
        accountStatus: 'active',
        adminId: id,
        createdAt: new Date().toISOString(),
        authProvider: 'school-id',
      };
      saveAllUsers([newUser, ...loadAllUsers()]);
      logAudit(currentUser, 'registration.approve', 'user', newUser.id, {
        name: approveReq.fullName, email: approveReq.email, role: targetRole,
        adminId: id,
      });
    }

    updateRequest(approveReq.id, {
      status: 'approved',
      assignedId: id,
      processedAt: new Date().toISOString(),
      processedBy: currentUser.name,
    });

    const kindLabel =
      approveReq.kind === 'student' ? 'Student ID' :
      approveReq.kind === 'teacher' ? 'Teacher ID' : 'Admin ID';
    const name = approveReq.fullName;
    setApproveReq(null);
    setAssignedId('');
    refresh();
    setNotice(`Approved ${name} — ${kindLabel} ${id} assigned.`);
    setTimeout(() => setNotice(null), 5000);
  }

  function confirmRejectRequest() {
    if (!rejectReqTarget || !currentUser) return;
    updateRequest(rejectReqTarget.id, {
      status: 'rejected',
      processedAt: new Date().toISOString(),
      processedBy: currentUser.name,
    });
    logAudit(currentUser, 'registration.reject', 'registration', rejectReqTarget.id, {
      name: rejectReqTarget.fullName, email: rejectReqTarget.email,
    });
    setRejectReqTarget(null);
    refresh();
  }

  function renderRequestTable(reqs: RegistrationRequest[], kindLabel: string) {
    if (reqs.length === 0) {
      return <Card><p className="sys-empty">No pending {kindLabel} requests.</p></Card>;
    }
    return (
      <Card>
        <div className="sys-table-wrap">
          <table className="sys-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>{kindLabel === 'teacher' ? 'Courses' : kindLabel === 'student' ? 'Grade' : '—'}</th>
                <th>Submitted</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {reqs.map((r) => (
                <tr key={r.id}>
                  <td>{r.fullName}</td>
                  <td>{r.email}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{r.phone}</td>
                  <td>
                    {r.kind === 'teacher' && (r.courses ?? []).join(', ')}
                    {r.kind === 'student' && r.grade}
                    {r.kind === 'super-admin' && '—'}
                  </td>
                  <td style={{ fontSize: 12 }}>
                    {new Date(r.submittedAt).toLocaleString()}
                  </td>
                  <td>
                    <div className="sys-row-actions">
                      <Button size="sm" onClick={() => openApproveRequest(r)}>
                        Approve &amp; assign ID
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setRejectReqTarget(r)}>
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
    );
  }

  return (
    <div className="sys-section">
      <div className="sys-section-head">
        <h2>Approvals</h2>
      </div>

      {notice && <div className="sys-note" role="status">{notice}</div>}

      <div className="sys-section-head" style={{ marginTop: 4 }}>
        <h2 style={{ fontSize: 15 }}>Student Registration Requests</h2>
      </div>
      {renderRequestTable(studentReqs, 'student')}

      <div className="sys-section-head" style={{ marginTop: 4 }}>
        <h2 style={{ fontSize: 15 }}>Teacher Registration Requests</h2>
      </div>
      <Card>
        <p className="sys-empty">
          Teacher sign-ups are approved by a SuperAdmin on the Teacher Approvals page.
        </p>
      </Card>

      <div className="sys-section-head" style={{ marginTop: 4 }}>
        <h2 style={{ fontSize: 15 }}>Admin Verification Requests</h2>
      </div>
      {adminLoadError ? (
        <Card><p className="sys-empty">{adminLoadError}</p></Card>
      ) : adminRequests.length === 0 ? (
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
                {adminRequests.map((u) => (
                  <tr key={u.id}>
                    <td>{u.email}</td>
                    <td>{u.role === 'super_admin' ? 'SuperAdmin' : 'SysAdmin'}</td>
                    <td style={{ fontSize: 12 }}>
                      {new Date(u.created_at).toLocaleDateString()}
                    </td>
                    <td>
                      <div className="sys-row-actions">
                        <Button size="sm" onClick={() => void verifyAdmin(u.id, 'approve')}>
                          Verify
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void verifyAdmin(u.id, 'reject')}>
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

      <div className="sys-section-head" style={{ marginTop: 4 }}>
        <h2 style={{ fontSize: 15 }}>Pending User Accounts</h2>
      </div>

      {pendingUsers.length === 0 ? (
        <Card><p className="sys-empty">No pending user accounts.</p></Card>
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
                {pendingUsers.map((u) => (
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
                        <Button size="sm" onClick={() => approveUser(u)}>Approve</Button>
                        <Button size="sm" variant="ghost" onClick={() => setRejectUserTarget(u)}>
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
        open={!!approveReq}
        onClose={() => setApproveReq(null)}
        title={
          approveReq?.kind === 'student'
            ? 'Approve registration & assign Student ID'
            : approveReq?.kind === 'teacher'
            ? 'Approve registration & assign Teacher ID'
            : 'Approve registration & assign Admin ID'
        }
      >
        {approveReq && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              <strong>{approveReq.fullName}</strong> — {approveReq.email}
            </p>
            {approveReq.kind === 'teacher' && (approveReq.courses ?? []).length > 0 && (
              <p style={{ margin: '4px 0 10px', fontSize: 13 }}>
                <strong>Courses:</strong> {(approveReq.courses ?? []).join(', ')}
                <span style={{ color: 'var(--text-muted)' }}>
                  {' '}— each will get its own unique Course ID.
                </span>
              </p>
            )}
            <div className="form-field">
              <label htmlFor="assign-id">
                {approveReq.kind === 'student' ? 'Student ID' :
                 approveReq.kind === 'teacher' ? 'Teacher ID (Admin ID)' : 'Admin ID'}
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="assign-id"
                  className="form-input"
                  value={assignedId}
                  onChange={(e) => setAssignedId(e.target.value)}
                  autoComplete="off"
                  style={{ flex: 1 }}
                />
                <Button type="button" variant="outline" onClick={handleGenerateAgain}>
                  Generate
                </Button>
              </div>
            </div>
            {approveError && <div className="sys-error" role="alert">{approveError}</div>}
            <div className="form-hint" style={{ textAlign: 'left' }}>
              {approveReq.kind === 'student' &&
                'The student will sign in with this ID + their full name.'}
              {approveReq.kind === 'teacher' &&
                'The teacher will sign in with this ID + their full name. Each course they registered will be created with its own Course ID.'}
              {approveReq.kind === 'super-admin' &&
                'The SuperAdmin will sign in with this ID + their full name.'}
              {approveReq.kind === 'sys-admin' &&
                'The SysAdmin will sign in with this ID + their full name.'}
            </div>
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setApproveReq(null)}>Cancel</Button>
              <Button onClick={confirmApproveRequest}>Approve &amp; Create Account</Button>
            </div>
          </>
        )}
      </Modal>

      <Modal
        open={!!rejectReqTarget}
        onClose={() => setRejectReqTarget(null)}
        title="Reject registration request?"
      >
        {rejectReqTarget && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              <strong>{rejectReqTarget.fullName}</strong> ({rejectReqTarget.email}) will be rejected.
            </p>
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setRejectReqTarget(null)}>Cancel</Button>
              <Button onClick={confirmRejectRequest}>Reject</Button>
            </div>
          </>
        )}
      </Modal>

      <Modal
        open={!!rejectUserTarget}
        onClose={() => setRejectUserTarget(null)}
        title="Reject registration?"
      >
        {rejectUserTarget && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              <strong>{rejectUserTarget.name}</strong> ({rejectUserTarget.email}) will be permanently removed.
            </p>
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setRejectUserTarget(null)}>Cancel</Button>
              <Button onClick={confirmRejectUser}>Reject</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
