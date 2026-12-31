import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { visibleNavItems } from '../../data/nav';
import { useTheme } from '../../lib/theme';
import { useAuth } from '../../lib/useAuth';

export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { theme, toggle } = useTheme();
  const { user } = useAuth();
  const location = useLocation();
  const items = visibleNavItems(user);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  return (
    <header className="navbar">
      <Link className="navbar__brand" to="/">
        <span className="navbar__brand-mark" aria-hidden="true">S</span>
        <span>SchoolOS</span>
      </Link>

      <div className="navbar__actions">
        {!user && (
          <>
            <Link className="navbar__login" to="/login">
              Log In
            </Link>
            <Link className="navbar__signup" to="/sign-up">
              Sign Up
            </Link>
          </>
        )}
        <button
          type="button"
          className="navbar__hamburger"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="navbar-menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          <Icon name={menuOpen ? 'x' : 'menu'} />
        </button>
      </div>

      {menuOpen && (
        <>
          <div
            className="navbar__backdrop"
            role="presentation"
            onClick={() => setMenuOpen(false)}
          />
          <div className="navbar__menu" id="navbar-menu">
            <nav className="navbar__links" aria-label="Primary navigation">
              {items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `navbar__link ${isActive ? 'is-active' : ''}`
                  }
                >
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>

            <div className="navbar__menu-divider" aria-hidden="true" />

            <label className="navbar__menu-row">
              <span>Language</span>
              <select aria-label="Language" defaultValue="en">
                <option value="en">English</option>
              </select>
            </label>

            <button
              type="button"
              className="navbar__menu-row navbar__menu-button"
              onClick={toggle}
            >
              <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
              <Icon name={theme === 'light' ? 'moon' : 'sun'} />
            </button>
          </div>
        </>
      )}
    </header>
  );
}
