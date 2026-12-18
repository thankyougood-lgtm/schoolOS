import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../lib/useAuth';
import {
  loadAllUsers,
  updateUser,
  type User,
} from '../../data/auth';
import {
  addAnnouncement,
  loadAnnouncements,
  type Announcement,
} from '../../data/teacherGroups';
import { logAudit } from '../../data/superAdmin';

const GRADES = ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];
const SUBJECTS = ['Mathematics', 'Physics', 'Chemistry', 'Biology', 'English'];

interface GroupData {
  key: string;
  name: string;
  description: string;
  members: User[];
}

type GroupKind = 'grade' | 'subject' | 'role';

function groupStudentsByGrade(users: User[]): GroupData[] {
  const activeStudents = users.filter(
    (u) => u.role === 'student' && u.accountStatus === 'active',
  );
  const byGrade = new Map<string, User[]>();
  for (const g of GRADES) byGrade.set(g, []);
  const unassigned: User[] = [];
  for (const u of activeStudents) {
    if (u.grade && GRADES.includes(u.grade)) {
      byGrade.get(u.grade)!.push(u);
    } else {
      unassigned.push(u);
    }
  }
  const groups: GroupData[] = GRADES.map((g) => ({
    key: `auto:grade:${g}`,
    name: g,
    description: 'Students',
    members: byGrade.get(g) ?? [],
  }));
  if (unassigned.length > 0) {
    groups.push({
      key: 'auto:grade:unassigned',
      name: 'Unassigned',
      description: 'Students without grade',
      members: unassigned,
    });
  }
  return groups;
}

function groupTeachersBySubject(users: User[]): GroupData[] {
  const activeTeachers = users.filter(
    (u) => u.role === 'teacher' && u.accountStatus === 'active',
  );
  const bySubject = new Map<string, User[]>();
  const allSubjects = new Set<string>(SUBJECTS);
  for (const u of activeTeachers) {
    if (u.subject) allSubjects.add(u.subject);
  }
  for (const s of allSubjects) bySubject.set(s, []);
  const unassigned: User[] = [];
  for (const u of activeTeachers) {
    if (u.subject && allSubjects.has(u.subject)) {
      bySubject.get(u.subject)!.push(u);
    } else {
      unassigned.push(u);
    }
  }
  const groups: GroupData[] = [...allSubjects].map((s) => ({
    key: `auto:subject:${s}`,
    name: s,
    description: 'Teachers',
    members: bySubject.get(s) ?? [],
  }));
  if (unassigned.length > 0) {
    groups.push({
      key: 'auto:subject:unassigned',
      name: 'Unassigned',
      description: 'Teachers without subject',
      members: unassigned,
    });
  }
  return groups;
}

function getAdminGroups(users: User[]): GroupData[] {
  return [
    {
      key: 'auto:role:super-admin',
      name: 'SuperAdmins',
      description: 'Exam supervisors',
      members: users.filter(
        (u) => u.role === 'super-admin' && u.accountStatus === 'active',
      ),
    },
    {
      key: 'auto:role:sys-admin',
      name: 'SysAdmins',
      description: 'Platform administrators',
      members: users.filter(
        (u) => u.role === 'sys-admin' && u.accountStatus === 'active',
      ),
    },
  ];
}

export default function ClassesSection() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>(() => loadAllUsers());
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [distributeGroup, setDistributeGroup] = useState<GroupData | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [distributeError, setDistributeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recent, setRecent] = useState<Announcement[]>(() =>
    loadAnnouncements().slice(0, 5),
  );

  function refresh() {
    setUsers(loadAllUsers());
    setRecent(loadAnnouncements().slice(0, 5));
  }

  function changeGrade(userId: string, newGrade: string) {
    if (!currentUser) return;
    updateUser(userId, { grade: newGrade || undefined });
    // Also update registration record so the student's verification card shows the same grade
    try {
      const regKey = `chschool-registration-${userId}`;
      const raw = localStorage.getItem(regKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        parsed.grade = newGrade;
        localStorage.setItem(regKey, JSON.stringify(parsed));
      }
    } catch { /* ignore */ }
    logAudit(currentUser, 'user.grade.change', 'user', userId, {
      grade: newGrade || 'unassigned',
    });
    refresh();
  }

  function changeSubject(userId: string, newSubject: string) {
    if (!currentUser) return;
    updateUser(userId, { subject: newSubject || undefined });
    logAudit(currentUser, 'user.subject.change', 'user', userId, {
      subject: newSubject || 'unassigned',
    });
    refresh();
  }

  function openDistribute(g: GroupData) {
    setDistributeGroup(g);
    setSubject('');
    setBody('');
    setDistributeError(null);
  }

  function sendDistribute() {
    if (!distributeGroup || !currentUser) return;
    if (subject.trim().length < 3) {
      setDistributeError('Subject must be at least 3 characters.');
      return;
    }
    if (body.trim().length < 5) {
      setDistributeError('Message must be at least 5 characters.');
      return;
    }
    const a: Announcement = {
      id: `A-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      groupId: distributeGroup.key,
      groupName: `${distributeGroup.name} (${distributeGroup.description})`,
      subject: subject.trim(),
      body: body.trim(),
      sentBy: currentUser.id,
      sentByName: currentUser.name,
      sentAt: new Date().toISOString(),
      recipientCount: distributeGroup.members.length,
    };
    addAnnouncement(a);
    logAudit(currentUser, 'group.distribute', 'group', distributeGroup.key, {
      name: a.groupName,
      subject: a.subject,
      recipients: a.recipientCount,
    });
    setDistributeGroup(null);
    setSubject('');
    setBody('');
    setDistributeError(null);
    setNotice(
      `Sent "${a.subject}" to ${a.recipientCount} member(s) in ${a.groupName}.`,
    );
    refresh();
    setTimeout(() => setNotice(null), 4000);
  }

  const studentGroups = groupStudentsByGrade(users);
  const teacherGroups = groupTeachersBySubject(users);
  const adminGroups = getAdminGroups(users);

  function renderGroupCard(
    group: GroupData,
    kind: GroupKind,
  ) {
    const isOpen = expandedKey === group.key;
    return (
      <div className="sc-card" key={group.key}>
        <div className="sc-card__head">
          <div>
            <div className="sc-card__name">{group.name}</div>
            <div className="sc-card__desc">{group.description}</div>
          </div>
          <span className="sc-card__count">{group.members.length}</span>
        </div>
        <div className="sc-card__actions">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setExpandedKey(isOpen ? null : group.key)}
            disabled={group.members.length === 0}
          >
            {isOpen ? 'Hide' : 'View'}
          </Button>
          <Button
            size="sm"
            onClick={() => openDistribute(group)}
            disabled={group.members.length === 0}
          >
            Distribute
          </Button>
        </div>
        {isOpen && (
          <ul className="sc-card__members">
            {group.members.map((m) => (
              <li key={m.id} className="sc-card__member">
                <div className="sc-card__member-info">
                  <div className="sc-card__member-name">{m.name}</div>
                  <div className="sc-card__member-meta">
                    {m.id}
                    {m.email ? ` · ${m.email}` : ''}
                  </div>
                </div>
                {kind === 'grade' && (
                  <select
                    className="sc-card__select"
                    value={m.grade ?? ''}
                    onChange={(e) => changeGrade(m.id, e.target.value)}
                    aria-label={`Grade for ${m.name}`}
                  >
                    <option value="">Unassigned</option>
                    {GRADES.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                )}
                {kind === 'subject' && (
                  <select
                    className="sc-card__select"
                    value={m.subject ?? ''}
                    onChange={(e) => changeSubject(m.id, e.target.value)}
                    aria-label={`Subject for ${m.name}`}
                  >
                    <option value="">Unassigned</option>
                    {SUBJECTS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                )}
                {kind === 'role' && (
                  <span className="sc-card__role-tag">{m.role}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="sys-section">
      <div className="sys-section-head">
        <h2>Classes &amp; Courses</h2>
      </div>

      <div className="sys-note">
        Auto-grouped from user attributes. Change a student&rsquo;s grade or a
        teacher&rsquo;s subject below to move them. SuperAdmins and SysAdmins
        are grouped by role.
      </div>

      {notice && <div className="sys-note" role="status">{notice}</div>}

      {/* Students by grade */}
      <div className="sc-section-title">Students by Grade</div>
      <div className="sc-grid">
        {studentGroups.map((g) => renderGroupCard(g, 'grade'))}
      </div>

      {/* Teachers by subject */}
      <div className="sc-section-title">Teachers by Subject</div>
      <div className="sc-grid">
        {teacherGroups.map((g) => renderGroupCard(g, 'subject'))}
      </div>

      {/* Admins */}
      <div className="sc-section-title">Admins</div>
      <div className="sc-grid">
        {adminGroups.map((g) => renderGroupCard(g, 'role'))}
      </div>

      {recent.length > 0 && (
        <>
          <div className="sc-section-title">Recent Announcements</div>
          <Card>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {recent.map((a) => (
                <li
                  key={a.id}
                  style={{
                    padding: '8px 0',
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: 13 }}>
                    {a.subject}{' '}
                    <span className="sc-card__count" style={{ marginLeft: 6 }}>
                      {a.groupName}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {a.recipientCount} recipient(s) ·{' '}
                    {new Date(a.sentAt).toLocaleString()}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      {/* Distribute modal */}
      <Modal
        open={!!distributeGroup}
        onClose={() => setDistributeGroup(null)}
        title="Distribute message"
      >
        {distributeGroup && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              Send to <strong>{distributeGroup.members.length}</strong>{' '}
              member(s) in <strong>{distributeGroup.name}</strong>{' '}
              ({distributeGroup.description}).
            </p>
            <div className="form-field">
              <label htmlFor="cd-subj">Subject</label>
              <input
                id="cd-subj"
                className="form-input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Exam schedule update"
              />
            </div>
            <div className="form-field">
              <label htmlFor="cd-body">Message</label>
              <textarea
                id="cd-body"
                className="form-input"
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write the message..."
              />
            </div>
            {distributeError && (
              <div className="sys-error" role="alert">{distributeError}</div>
            )}
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setDistributeGroup(null)}>
                Cancel
              </Button>
              <Button onClick={sendDistribute}>Send</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
