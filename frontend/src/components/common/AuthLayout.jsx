import React from 'react';
import { FaCircleCheck } from 'react-icons/fa6';
import Logo from './Logo';
import { SITE } from '../../config/site';

const POINTS = [
  'Save favourite homes to your wishlist',
  'Send buy and rent requests in a few clicks',
  'Follow every request from your dashboard',
];

// Two-panel card for the login and register pages: the brand photo with a
// short welcome on one side, the form on the other.
const AuthLayout = ({ visualTitle, visualText, title, subtitle, wide = false, children }) => (
  <section className="dh-auth">
    <div className={`dh-auth-card dh-glass ${wide ? 'dh-auth-wide' : ''}`}>
      <aside className="dh-auth-visual" style={{ '--auth-image': `url("${SITE.heroImage}")` }}>
        <Logo />
        <div>
          <h2>{visualTitle}</h2>
          <p className="mb-0">{visualText}</p>
          <ul className="dh-auth-points">
            {POINTS.map((point) => (
              <li key={point}><FaCircleCheck aria-hidden="true" />{point}</li>
            ))}
          </ul>
        </div>
      </aside>
      <div className="dh-auth-form">
        <h1>{title}</h1>
        <p className="dh-lead">{subtitle}</p>
        {children}
      </div>
    </div>
  </section>
);

export default AuthLayout;
