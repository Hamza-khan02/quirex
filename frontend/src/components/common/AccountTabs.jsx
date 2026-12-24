import React from 'react';
import { NavLink } from 'react-router-dom';
import { IoSearch, IoHeartOutline, IoTimeOutline, IoCalendarOutline, IoKeyOutline, IoPersonOutline, IoHomeOutline, IoChatbubblesOutline } from 'react-icons/io5';
import { getUser, isLister } from '../../config/auth';

const USER_TABS = [
  { to: '/user-property', label: 'Browse', icon: <IoSearch /> },
  { to: '/user-wishlist', label: 'Wishlist', icon: <IoHeartOutline /> },
  { to: '/user-requests', label: 'Requests', icon: <IoTimeOutline /> },
  { to: '/user-visits', label: 'Visits', icon: <IoCalendarOutline /> },
  { to: '/user-bought', label: 'My Properties', icon: <IoKeyOutline /> },
  { to: '/user-profile', label: 'Profile', icon: <IoPersonOutline /> },
];

// Owners and agents
const LISTER_TABS = [
  { to: '/my-listings', label: 'My Listings', icon: <IoHomeOutline /> },
  { to: '/my-messages', label: 'Messages', icon: <IoChatbubblesOutline /> },
  { to: '/my-profile', label: 'Profile', icon: <IoPersonOutline /> },
];

// Section switcher shown in the header of every account page.
const AccountTabs = () => {
  const tabs = isLister(getUser()) ? LISTER_TABS : USER_TABS;
  return (
    <nav className="dh-account-tabs" aria-label="Account">
      {tabs.map((tab) => (
        <NavLink key={tab.to} to={tab.to}>
          <span aria-hidden="true">{tab.icon}</span>{tab.label}
        </NavLink>
      ))}
    </nav>
  );
};

export default AccountTabs;
