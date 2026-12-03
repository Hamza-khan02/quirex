import React from 'react';
import { FaUsers, FaGem, FaHeadset, FaShieldHalved } from 'react-icons/fa6';
import { SITE } from '../../config/site';

const ICONS = {
  families: { icon: <FaUsers />, tone: '' },
  properties: { icon: <FaGem />, tone: 'dh-icon-warm' },
  support: { icon: <FaHeadset />, tone: '' },
  secure: { icon: <FaShieldHalved />, tone: 'dh-icon-warm' },
};

// The glass panel of promises that overlaps the bottom of the home photo.
// The wording lives in config/site.js.
const TrustBar = () => (
  <section className="dh-trust dh-ring" aria-label={`Why choose ${SITE.name}`}>
    {SITE.trust.map((item) => {
      const look = ICONS[item.icon] ?? ICONS.families;
      return (
        <div key={item.title} className="dh-trust-item">
          <span className={`dh-icon dh-icon-sm ${look.tone}`} aria-hidden="true">{look.icon}</span>
          <div>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </div>
        </div>
      );
    })}
  </section>
);

export default TrustBar;
