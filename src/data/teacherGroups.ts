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

const daysAgo = (d: number) =>
  new Date(Date.now() - d * 86400_000).toISOString();

function seedGroups(): TeacherGroup[] {
  return [
    {
      id: 'G-001',
      name: 'Mathematics Teachers',
      description: 'All teachers of mathematics.',
      teacherIds: ['T-001'],
      createdAt: daysAgo(20),
      updatedAt: daysAgo(20),
    },
    {
      id: 'G-002',
      name: 'Physics Teachers',
      description: 'Physics department.',
      teacherIds: ['T-002'],
      createdAt: daysAgo(18),
      updatedAt: daysAgo(18),
    },
    {
      id: 'G-003',
      name: 'English Teachers',
      description: 'English and literature teachers.',
      teacherIds: ['T-003'],
      createdAt: daysAgo(15),
      updatedAt: daysAgo(15),
    },
  ];
}

export function loadGroups(): TeacherGroup[] {
  try {
    const raw = localStorage.getItem(GROUPS_KEY);
    if (raw) return JSON.parse(raw) as TeacherGroup[];
    const seed = seedGroups();
    localStorage.setItem(GROUPS_KEY, JSON.stringify(seed));
    return seed;
  } catch {
    return seedGroups();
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
