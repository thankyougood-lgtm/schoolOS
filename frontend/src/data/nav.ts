import type { IconName } from '../components/ui/Icon';
import type { Role, User } from './auth';

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Roles that see this item after sign-in. Unset means every role sees it. */
  roles?: Role[];
  /** When true, a visitor who is not signed in sees the item too. */
  showSignedOut?: boolean;
}

export const navItems: NavItem[] = [
  { to: '/', label: 'Home', icon: 'house' },
  // Visitors see the portal so they can sign in. Students keep it after sign-in.
  { to: '/student-portal', label: 'Student Portal', icon: 'users', roles: ['student'], showSignedOut: true },
  { to: '/exam-entry', label: 'Exam Entry', icon: 'pencil', roles: ['teacher'] },
  { to: '/super-admin', label: 'SuperAdmin', icon: 'shield', roles: ['super-admin'] },
  { to: '/sys-admin', label: 'SysAdmin', icon: 'gear', roles: ['sys-admin'] },
  { to: '/settings', label: 'Settings', icon: 'info' },
  { to: '/about', label: 'About Us', icon: 'book' },
];

/** The items one visitor may see, based on the account they are signed in with. */
export function visibleNavItems(user: User | null): NavItem[] {
  return navItems.filter((item) => {
    if (!item.roles) return true;
    if (!user) return item.showSignedOut === true;
    return item.roles.includes(user.role);
  });
}
