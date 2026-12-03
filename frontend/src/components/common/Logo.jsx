import React from 'react';
import { Link } from 'react-router-dom';
import { GoHomeFill } from 'react-icons/go';
import { SITE } from '../../config/site';

// Brand mark and name. Pass `to` to make it a link.
const Logo = ({ to, className = '' }) => {
  const content = (
    <>
      <span className="dh-logo-mark" aria-hidden="true"><GoHomeFill /></span>
      {SITE.name}
    </>
  );
  return to
    ? <Link to={to} className={`dh-logo ${className}`}>{content}</Link>
    : <span className={`dh-logo ${className}`}>{content}</span>;
};

export default Logo;
