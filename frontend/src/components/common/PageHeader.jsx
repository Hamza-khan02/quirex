import React from 'react';
import { SITE } from '../../config/site';

// The banner at the top of inner pages. It slides up under the floating
// navbar. `variant="photo"` puts the brand photo behind white text;
// `align="center"` centres the text. `children` go under the subtitle
// (breadcrumbs, tabs, buttons).
const PageHeader = ({ eyebrow, title, subtitle, variant = 'soft', align = 'left', image = SITE.heroImage, children }) => (
  <header
    className={`dh-page-header dh-page-header--${variant} ${align === 'center' ? 'dh-page-header--center' : ''}`}
    style={variant === 'photo' ? { '--ph-image': `url("${image}")` } : undefined}
  >
    <div className="dh-container dh-page-header-inner">
      {eyebrow && <p className="dh-eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {subtitle && <p className="dh-page-header-lead">{subtitle}</p>}
      {children}
    </div>
  </header>
);

export default PageHeader;
