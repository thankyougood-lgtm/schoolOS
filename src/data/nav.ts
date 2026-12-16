import type { IconName } from '../components/ui/Icon';

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
}

export const navItems: NavItem[] = [
  { to: '/', label: 'Home', icon: 'house' },
  { to: '/student-portal', label: 'Student Portal', icon: 'users' },
  { to: '/exam-entry', label: 'Exam Entry', icon: 'pencil' },
  { to: '/super-admin', label: 'SuperAdmin', icon: 'shield' },
  { to: '/sys-admin', label: 'SysAdmin', icon: 'gear' },
  { to: '/settings', label: 'Settings', icon: 'info' },
  { to: '/about', label: 'About Us', icon: 'book' },
];
