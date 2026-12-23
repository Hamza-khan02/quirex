import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FaScaleBalanced } from 'react-icons/fa6';
import { IoCloseOutline } from 'react-icons/io5';
import { MAX_COMPARE, clearCompare, useCompareIds } from '../../config/compare';

// Floating bar at the bottom of every page while properties are picked for
// comparison, with a link to the Compare page. Hidden on that page itself.
const CompareBar = () => {
  const ids = useCompareIds();
  const { pathname } = useLocation();
  const visible = ids.length > 0 && pathname !== '/compare';

  // Room at the bottom of the page so the bar never covers the footer.
  useEffect(() => {
    document.body.classList.toggle('has-compare-bar', visible);
    return () => document.body.classList.remove('has-compare-bar');
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="dh-compare-bar" role="region" aria-label="Compare properties">
      <span className="dh-icon dh-icon-sm" aria-hidden="true"><FaScaleBalanced /></span>
      <p className="mb-0">
        <b>{ids.length} of {MAX_COMPARE}</b> picked to compare
        {ids.length < 2 && <span className="dh-compare-bar-hint"> · pick one more</span>}
      </p>
      <Link to="/compare" className="dh-btn dh-btn-sm">Compare Now</Link>
      <button type="button" onClick={clearCompare} className="dh-compare-clear" aria-label="Clear the compare list">
        <IoCloseOutline aria-hidden="true" />
      </button>
    </div>
  );
};

export default CompareBar;
