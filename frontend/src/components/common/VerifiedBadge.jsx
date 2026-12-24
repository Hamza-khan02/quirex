import React from 'react';
import { MdVerified } from 'react-icons/md';

// Shown next to an owner or agent whose details the admin has checked.
const VerifiedBadge = ({ className = '' }) => (
  <span className={`dh-verified ${className}`} title="Our team has checked this person's details">
    <MdVerified aria-hidden="true" />Verified
  </span>
);

export default VerifiedBadge;
