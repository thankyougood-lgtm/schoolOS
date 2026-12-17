import { Fragment, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../lib/useAuth';
import {
  loadAllUsers,
  type User,
} from '../../data/auth';
import {
  loadGroups,
  saveGroups,
  newGroupId,
  loadAnnouncements,
  addAnnouncement,
  type TeacherGroup,
  type Announcement,
} from '../../data/teacherGroups';
import { logAudit } from '../../data/superAdmin';

interface GroupForm {
  name: string;
  description: string;
  teacherIds: string[];
}

const EMPTY_FORM: GroupForm = { name: '', description: '', teacherIds: [] };

export default function TeacherGroupsSection() {
  const { user: currentUser } = useAuth();
  const [groups, setGroups] = useState<TeacherGroup[]>(() => loadGroups());
  const [announcements, setAnnouncements] = useState<Announcement[]>(() =>
    loadAnnouncements(),
  );
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TeacherGroup | null>(null);
  const [editTarget, setEditTarget] = useState<TeacherGroup | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState<GroupForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const [distributeTarget, setDistributeTarget] = useState<TeacherGroup | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [distributeError, setDistributeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const teachers: User[] = loadAllUsers().filter(
    (u) => u.role === 'teacher' && u.accountStatus !== 'disabled',
  );

  function refresh() {
    setGroups(loadGroups());
    setAnnouncements(loadAnnouncements());
  }

  function teacherName(id: string): string {
    return loadAllUsers().find((u) => u.id === id)?.name ?? id;
  }

  function openNew() {
    setForm(EMPTY_FORM);
    setFormError(null);
    setShowNew(true);
  }

  function openEdit(g: TeacherGroup) {
    setForm({
      name: g.name,
      description: g.description,
      teacherIds: [...g.teacherIds],
    });
    setFormError(null);
    setEditTarget(g);
  }

  function toggleTeacher(id: string) {
    setForm((f) => ({
      ...f,
      teacherIds: f.teacherIds.includes(id)
        ? f.teacherIds.filter((t) => t !== id)
        : [...f.teacherIds, id],
    }));
  }

  function validateForm(): string | null {
    if (form.name.trim().length < 2) return 'Name must be at least 2 characters.';
    if (form.teacherIds.length === 0) return 'Pick at least one teacher.';
    return null;
  }

  function createGroup() {
    const err = validateForm();
    if (err) { setFormError(err); return; }
    if (!currentUser) return;
    const all = loadGroups();
    const now = new Date().toISOString();
    const g: TeacherGroup = {
      id: newGroupId(),
      name: form.name.trim(),
      description: form.description.trim(),
      teacherIds: [...form.teacherIds],
      createdAt: now,
      updatedAt: now,
    };
    saveGroups([g, ...all]);
    logAudit(currentUser, 'group.create', 'group', g.id, {
      name: g.name,
      teacherCount: g.teacherIds.length,
    });
    refresh();
    setShowNew(false);
    setNotice(`Created group "${g.name}" with ${g.teacherIds.length} teacher(s).`);
    setTimeout(() => setNotice(null), 3000);
  }

  function updateGroup() {
    if (!editTarget || !currentUser) return;
    const err = validateForm();
    if (err) { setFormError(err); return; }
    const all = loadGroups();
    const now = new Date().toISOString();
    saveGroups(
      all.map((g) =>
        g.id === editTarget.id
          ? {
              ...g,
              name: form.name.trim(),
              description: form.description.trim(),
              teacherIds: [...form.teacherIds],
              updatedAt: now,
            }
          : g,
      ),
    );
    logAudit(currentUser, 'group.update', 'group', editTarget.id, {
      name: form.name.trim(),
      teacherCount: form.teacherIds.length,
    });
    refresh();
    setEditTarget(null);
    setNotice(`Updated "${form.name.trim()}".`);
    setTimeout(() => setNotice(null), 3000);
  }

  function confirmDelete() {
    if (!deleteTarget || !currentUser) return;
    const all = loadGroups();
    saveGroups(all.filter((g) => g.id !== deleteTarget.id));
    logAudit(currentUser, 'group.delete', 'group', deleteTarget.id, {
      name: deleteTarget.name,
    });
    setDeleteTarget(null);
    refresh();
  }

  function openDistribute(g: TeacherGroup) {
    setDistributeTarget(g);
    setSubject('');
    setBody('');
    setDistributeError(null);
  }

  function sendDistribution() {
    if (!distributeTarget || !currentUser) return;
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
      groupId: distributeTarget.id,
      groupName: distributeTarget.name,
      subject: subject.trim(),
      body: body.trim(),
      sentBy: currentUser.id,
      sentByName: currentUser.name,
      sentAt: new Date().toISOString(),
      recipientCount: distributeTarget.teacherIds.length,
    };
    addAnnouncement(a);
    logAudit(currentUser, 'group.distribute', 'group', distributeTarget.id, {
      name: distributeTarget.name,
      subject: a.subject,
      recipients: a.recipientCount,
    });
    refresh();
    setDistributeTarget(null);
    setNotice(
      `Sent "${a.subject}" to ${a.recipientCount} teacher(s) in ${a.groupName}.`,
    );
    setTimeout(() => setNotice(null), 4000);
  }

  return (
    <div className="sys-section">
      <div className="sys-section-head">
        <h2>Teacher Groups</h2>
        <div className="sys-head-actions">
          <Button size="sm" onClick={openNew}>+ New Group</Button>
        </div>
      </div>

      <div className="sys-note">
        Group teachers by department, subject, or cohort. Distribute messages
        to every teacher in a group. SysAdmin does not see exams, questions,
        or results.
      </div>

      {notice && <div className="sys-note" role="status">{notice}</div>}

      {groups.length === 0 ? (
        <Card>
          <p className="sys-empty">
            No groups yet. Click &ldquo;+ New Group&rdquo; to create one.
          </p>
        </Card>
      ) : (
        <Card>
          <div className="sys-table-wrap">
            <table className="sys-table">
              <thead>
                <tr>
                  <th>Group</th>
                  <th>Description</th>
                  <th>Members</th>
                  <th>Updated</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.id}>
                    <tr>
                      <td><strong>{g.name}</strong></td>
                      <td>{g.description || '—'}</td>
                      <td>{g.teacherIds.length}</td>
                      <td style={{ fontSize: 12 }}>
                        {new Date(g.updatedAt).toLocaleDateString()}
                      </td>
                      <td>
                        <div className="sys-row-actions">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setViewingId(viewingId === g.id ? null : g.id)
                            }
                            aria-expanded={viewingId === g.id}
                          >
                            {viewingId === g.id ? 'Hide' : 'View'}
                          </Button>
                          <Button size="sm" onClick={() => openDistribute(g)}>
                            Distribute
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(g)}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDeleteTarget(g)}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                    {viewingId === g.id && (
                      <tr>
                        <td colSpan={5}>
                          {g.teacherIds.length === 0 ? (
                            <div className="sys-note">No teachers in this group.</div>
                          ) : (
                            <div style={{ padding: '8px 4px' }}>
                              <strong style={{ fontSize: 13 }}>Members:</strong>
                              <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13 }}>
                                {g.teacherIds.map((id) => {
                                  const t = loadAllUsers().find((u) => u.id === id);
                                  return (
                                    <li key={id}>
                                      {teacherName(id)}
                                      {t?.subject ? ` — ${t.subject}` : ''}{' '}
                                      <span style={{ color: 'var(--text-muted)' }}>
                                        ({id})
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Announcements log */}
      <div className="sys-section-head" style={{ marginTop: 8 }}>
        <h2 style={{ fontSize: 16 }}>Distributed Announcements</h2>
      </div>

      {announcements.length === 0 ? (
        <Card>
          <p className="sys-empty">
            No announcements sent yet. Use &ldquo;Distribute&rdquo; on a group.
          </p>
        </Card>
      ) : (
        <Card>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {announcements.map((a) => (
              <li
                key={a.id}
                style={{
                  padding: '12px 0',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 4 }}>
                  {a.subject}{' '}
                  <span
                    className="sys-badge sys-badge--active"
                    style={{ marginLeft: 6 }}
                  >
                    {a.groupName}
                  </span>
                </div>
                <div style={{ fontSize: 13, marginBottom: 6 }}>{a.body}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Sent by {a.sentByName} ·{' '}
                  {new Date(a.sentAt).toLocaleString()} ·{' '}
                  {a.recipientCount} recipient(s)
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* New group modal */}
      <Modal
        open={showNew}
        onClose={() => setShowNew(false)}
        title="Create teacher group"
      >
        <div className="form-field">
          <label htmlFor="g-name">Group name</label>
          <input
            id="g-name"
            className="form-input"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Grade 12 Science Teachers"
          />
        </div>
        <div className="form-field">
          <label htmlFor="g-desc">Description (optional)</label>
          <input
            id="g-desc"
            className="form-input"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>
        <div className="form-field">
          <label>Teachers in this group</label>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: 8,
              border: '1px solid var(--border)',
              borderRadius: 8,
              maxHeight: 200,
              overflowY: 'auto',
              background: 'var(--bg-subtle)',
            }}
          >
            {teachers.length === 0 && (
              <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                No active teachers available.
              </span>
            )}
            {teachers.map((t) => (
              <label
                key={t.id}
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={form.teacherIds.includes(t.id)}
                  onChange={() => toggleTeacher(t.id)}
                />
                <span>
                  {t.name}
                  {t.subject ? ` — ${t.subject}` : ''}{' '}
                  <span style={{ color: 'var(--text-muted)' }}>({t.email})</span>
                </span>
              </label>
            ))}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
            {form.teacherIds.length} selected
          </div>
        </div>
        {formError && <div className="sys-error" role="alert">{formError}</div>}
        <div className="form-actions">
          <Button variant="ghost" onClick={() => setShowNew(false)}>Cancel</Button>
          <Button onClick={createGroup}>Create Group</Button>
        </div>
      </Modal>

      {/* Edit group modal */}
      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title="Edit teacher group"
      >
        {editTarget && (
          <>
            <div className="form-field">
              <label htmlFor="e-name">Group name</label>
              <input
                id="e-name"
                className="form-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="e-desc">Description (optional)</label>
              <input
                id="e-desc"
                className="form-input"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>Teachers in this group</label>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  padding: 8,
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  maxHeight: 200,
                  overflowY: 'auto',
                  background: 'var(--bg-subtle)',
                }}
              >
                {teachers.map((t) => (
                  <label
                    key={t.id}
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={form.teacherIds.includes(t.id)}
                      onChange={() => toggleTeacher(t.id)}
                    />
                    <span>
                      {t.name}
                      {t.subject ? ` — ${t.subject}` : ''}
                    </span>
                  </label>
                ))}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                {form.teacherIds.length} selected
              </div>
            </div>
            {formError && <div className="sys-error" role="alert">{formError}</div>}
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setEditTarget(null)}>Cancel</Button>
              <Button onClick={updateGroup}>Save Changes</Button>
            </div>
          </>
        )}
      </Modal>

      {/* Distribute modal */}
      <Modal
        open={!!distributeTarget}
        onClose={() => setDistributeTarget(null)}
        title="Distribute message"
      >
        {distributeTarget && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              Send to <strong>{distributeTarget.teacherIds.length}</strong>{' '}
              teacher(s) in <strong>{distributeTarget.name}</strong>.
            </p>
            <div className="form-field">
              <label htmlFor="d-subj">Subject</label>
              <input
                id="d-subj"
                className="form-input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Department meeting Friday"
              />
            </div>
            <div className="form-field">
              <label htmlFor="d-body">Message</label>
              <textarea
                id="d-body"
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
              <Button variant="ghost" onClick={() => setDistributeTarget(null)}>
                Cancel
              </Button>
              <Button onClick={sendDistribution}>Send</Button>
            </div>
          </>
        )}
      </Modal>

      {/* Delete confirm */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete group?"
      >
        {deleteTarget && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              <strong>{deleteTarget.name}</strong> will be removed. The
              teachers in the group are not deleted.
            </p>
            <div className="form-actions">
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button onClick={confirmDelete}>Delete</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
