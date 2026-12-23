import React from 'react';
import { NavLink } from 'react-router-dom';
import { IoSearch, IoHeartOutline, IoTimeOutline, IoCalendarOutline, IoKeyOutline, IoPersonOutline } from 'react-icons/io5';

const TABS = [
  { to: '/user-property', label: 'Browse', icon: <IoSearch /> },
  { to: '/user-wishlist', label: 'Wishlist', icon: <IoHeartOutline /> },
  { to: '/user-requests', label: 'Requests', icon: <IoTimeOutline /> },
  { to: '/user-visits', label: 'Visits', icon: <IoCalendarOutline /> },
  { to: '/user-bought', label: 'My Properties', icon: <IoKeyOutline /> },
  { to: '/user-profile', label: 'Profile', icon: <IoPersonOutline /> },
];

// Section switcher shown in the header of every user dashboard page.
const AccountTabs = () => (
  <nav className="dh-account-tabs" aria-label="Account">
    {TABS.map((tab) => (
      <NavLink key={tab.to} to={tab.to}>
        <span aria-hidden="true">{tab.icon}</span>{tab.label}
      </NavLink>
    ))}
  </nav>
);

export default AccountTabs;
