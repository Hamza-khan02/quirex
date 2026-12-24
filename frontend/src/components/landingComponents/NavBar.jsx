import React, { useEffect, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { FaArrowRight } from 'react-icons/fa6';
import { IoLogOutOutline } from 'react-icons/io5';
import Logo from '../common/Logo';
import { getUser, clearSession, isLister } from '../../config/auth';

const LINKS = {
  admin: [
    { to: '/admin-dashboard', label: 'Dashboard' },
    { to: '/admin-add', label: 'Add' },
    { to: '/admin-list', label: 'List' },
    { to: '/admin-requests', label: 'Requests' },
    { to: '/admin-visits', label: 'Visits' },
    { to: '/admin-sold', label: 'Sold' },
    { to: '/admin-user', label: 'Users' },
    { to: '/admin-profile', label: 'Profile' },
    { to: '/admin-contact', label: 'Contact' },
  ],
  user: [
    { to: '/user-property', label: 'Properties' },
    { to: '/home-planner', label: 'AI Planner' },
    { to: '/user-wishlist', label: 'Wishlist' },
    { to: '/user-requests', label: 'Requests' },
    { to: '/user-visits', label: 'Visits' },
    { to: '/user-bought', label: 'My Properties' },
    { to: '/user-profile', label: 'Profile' },
    { to: '/contact', label: 'Contact' },
  ],
  // Owners and agents
  lister: [
    { to: '/my-listings', label: 'My Listings' },
    { to: '/my-messages', label: 'Messages' },
    { to: '/property', label: 'Properties' },
    { to: '/home-planner', label: 'AI Planner' },
    { to: '/my-profile', label: 'Profile' },
    { to: '/contact', label: 'Contact' },
  ],
  guest: [
    { to: '/', label: 'Home', end: true },
    { to: '/property', label: 'Properties' },
    { to: '/home-planner', label: 'AI Planner' },
    { to: '/about', label: 'About' },
    { to: '/services', label: 'Services' },
    { to: '/contact', label: 'Contact' },
  ],
};

// Floating glass navbar. Its links depend on who is logged in.
const NavBar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setUser(getUser());
  }, []);

  // Close the mobile menu after moving to another page.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const handleLogout = () => {
    clearSession();
    navigate('/login');
  };

  const role = user?.userType === 'admin' || user?.userType === 'user' ? user.userType : isLister(user) ? 'lister' : 'guest';

  return (
    <div className="dh-nav-wrap">
      <nav className="navbar navbar-expand-lg dh-nav" aria-label="Main">
        <Logo to="/" className="navbar-brand me-0" />
        <button
          className="navbar-toggler"
          type="button"
          aria-controls="dh-nav-menu"
          aria-expanded={open}
          aria-label="Toggle navigation"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="navbar-toggler-icon"></span>
        </button>
        <div id="dh-nav-menu" className={`collapse navbar-collapse ${open ? 'show' : ''}`}>
          <ul className="navbar-nav">
            {LINKS[role].map((link) => (
              <li key={link.to} className="nav-item">
                <NavLink to={link.to} end={link.end} className="nav-link">{link.label}</NavLink>
              </li>
            ))}
          </ul>
          <div className="dh-nav-actions">
            {role === 'guest' ? (
              <>
                <NavLink to="/login" className="nav-link">Login</NavLink>
                <Link to="/register" className="dh-btn">Get Started <FaArrowRight aria-hidden="true" /></Link>
              </>
            ) : (
              <button type="button" onClick={handleLogout} className="dh-btn dh-btn-glass">
                <IoLogOutOutline aria-hidden="true" /> Logout
              </button>
            )}
          </div>
        </div>
      </nav>
    </div>
  );
};

export default NavBar;
