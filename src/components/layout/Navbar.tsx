import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { navItems } from '../../data/nav';
import { useTheme } from '../../lib/theme';

export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { theme, toggle } = useTheme();

  return (
    <header className="navbar">
      <nav className="navbar__nav" aria-label="Primary navigation">
        <button
          type="button"
          className="navbar__hamburger"
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <Icon name="menu" />
        </button>

        <div className={`navbar__items ${menuOpen ? 'is-open' : ''}`}>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `nav-pill ${isActive ? 'is-active' : ''}`
              }
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      <div className="navbar__right">
        <Link className="navbar__signup" to="/sign-up">
          Sign Up
        </Link>
        <span className="navbar__divider" aria-hidden="true" />
        <label className="navbar__lang">
          <span className="sr-only">Language</span>
          <select aria-label="Language" defaultValue="en">
            <option value="en">English</option>
          </select>
        </label>
        <span className="navbar__divider" aria-hidden="true" />
        <button
          type="button"
          className="icon-button"
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          onClick={toggle}
        >
          <Icon name={theme === 'light' ? 'moon' : 'sun'} />
        </button>
      </div>
    </header>
  );
}
