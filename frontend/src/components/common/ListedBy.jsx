import React from 'react';
import { Link } from 'react-router-dom';
import { IoCallOutline, IoChatbubblesOutline } from 'react-icons/io5';
import { FaWhatsapp } from 'react-icons/fa6';
import VerifiedBadge from './VerifiedBadge';
import { getImageUrl } from '../../config/api';
import { getUser } from '../../config/auth';
import { SITE } from '../../config/site';
import { listerLabel, telLink, whatsappLink, memberSince } from '../../config/lister';

const Avatar = ({ picture, name }) => (
  <span className="dh-lister-avatar" aria-hidden="true">
    {picture ? <img src={getImageUrl(picture)} alt="" /> : <span>{(name || '?').charAt(0).toUpperCase()}</span>}
  </span>
);

// Who a property is listed by, on its page: the owner or agent with their
// Verified badge, and ways to reach them. Logged-in visitors get the phone
// number (call or WhatsApp); others are asked to log in. Properties the
// site's team lists say so.
const ListedBy = ({ property }) => {
  const user = getUser();
  const lister = property.lister;

  if (!lister) {
    return (
      <section className="dh-lister" aria-label="Listed by">
        <p className="dh-lister-eyebrow">Listed by</p>
        <div className="dh-lister-head">
          <Avatar name={SITE.name} />
          <div>
            <p className="dh-lister-name">{SITE.name} team</p>
            <p className="dh-lister-meta">Ask us anything about this property.</p>
          </div>
        </div>
      </section>
    );
  }

  const isOwn = user?._id === lister._id;
  const call = telLink(lister.contact);
  const whatsapp = whatsappLink(lister.contact, `Hi ${lister.name}, I saw "${property.title}" on ${SITE.name}. Is it still available?`);
  const since = memberSince(lister.memberSince);

  return (
    <section className="dh-lister" aria-label="Listed by">
      <p className="dh-lister-eyebrow">Listed by</p>
      <div className="dh-lister-head">
        <Avatar picture={lister.profile} name={lister.name} />
        <div>
          <p className="dh-lister-name">
            {lister.name}
            {lister.verified && <VerifiedBadge />}
          </p>
          <p className="dh-lister-meta">
            {listerLabel(lister)}
            {lister.agency && ` · ${lister.agency}`}
          </p>
          {lister.reraNumber && <p className="dh-lister-meta">RERA No. {lister.reraNumber}</p>}
          {since && <p className="dh-lister-meta">{since}</p>}
        </div>
      </div>

      {!lister.verified && (
        <p className="dh-lister-warning">
          Not verified by our team yet. Check the papers yourself before you pay anything.
        </p>
      )}

      {isOwn && (
        <p className="dh-lister-note mb-0">
          This is your listing. Buyers' messages appear under <Link to="/my-messages">Messages</Link>.
        </p>
      )}

      {!isOwn && !user && (
        <Link to="/login" className="btn dh-btn-outline w-100">Log in to see the phone number</Link>
      )}

      {!isOwn && user && (call || whatsapp || user.userType === 'user') && (
        <div className="dh-lister-actions">
          {call && (
            <a href={call} className="btn dh-btn-outline">
              <IoCallOutline aria-hidden="true" /> {lister.contact}
            </a>
          )}
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn dh-btn-outline">
              <FaWhatsapp aria-hidden="true" /> WhatsApp
            </a>
          )}
          {user.userType === 'user' && !property.isSold && (
            <a href="#contact-lister" className="btn dh-btn-outline">
              <IoChatbubblesOutline aria-hidden="true" /> Message
            </a>
          )}
        </div>
      )}
    </section>
  );
};

export default ListedBy;
