export interface TeacherGroup {
  id: string;
  name: string;
  description: string;
  teacherIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Announcement {
  id: string;
  groupId: string;
  groupName: string;
  subject: string;
  body: string;
  sentBy: string;
  sentByName: string;
  sentAt: string;
  recipientCount: number;
}

const GROUPS_KEY = 'chschool-teacher-groups';
const ANNOUNCE_KEY = 'chschool-group-announcements';

export function loadGroups(): TeacherGroup[] {
  try {
    const raw = localStorage.getItem(GROUPS_KEY);
    return raw ? (JSON.parse(raw) as TeacherGroup[]) : [];
  } catch {
    return [];
  }
}

export function saveGroups(groups: TeacherGroup[]): void {
  localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
}

export function newGroupId(): string {
  return `G-${Date.now().toString().slice(-5)}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
}

export function loadAnnouncements(): Announcement[] {
  try {
    const raw = localStorage.getItem(ANNOUNCE_KEY);
    return raw ? (JSON.parse(raw) as Announcement[]) : [];
  } catch {
    return [];
  }
}

export function saveAnnouncements(list: Announcement[]): void {
  localStorage.setItem(ANNOUNCE_KEY, JSON.stringify(list));
}

export function addAnnouncement(a: Announcement): void {
  const list = loadAnnouncements();
  saveAnnouncements([a, ...list]);
}
