import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IoChatbubblesOutline, IoHomeOutline } from 'react-icons/io5';
import NavBar from '../landingComponents/NavBar';
import PageHeader from '../common/PageHeader';
import AccountTabs from '../common/AccountTabs';
import PropertyCard from '../common/PropertyCard';
import VerifiedBadge from '../common/VerifiedBadge';
import { api } from '../../config/api';
import { getUser, updateStoredUser } from '../../config/auth';
import { listerLabel } from '../../config/lister';
import { SITE } from '../../config/site';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// An owner's or agent's home page: whether their account is verified, and
// the properties the admin listed under their name with how many buyers
// wrote about each.
const ListerListings = () => {
  const [account, setAccount] = useState(null);
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api.get('/api/my-listings').then((response) => {
      if (response?.data?.code == 200) {
        setAccount(response.data.data.account);
        setItems(response.data.data.items);
        // The admin may have verified the account since it logged in.
        const stored = getUser();
        if (stored) updateStoredUser({ ...stored, verified: response.data.data.account.verified });
      }
      setLoaded(true);
    });
  }, []);

  const who = listerLabel({ type: getUser()?.userType });

  return (
    <>
      <NavBar />
      <PageHeader
        eyebrow={who}
        title="My Listings"
        subtitle={`Properties ${SITE.name} lists under your name. Buyers see your name and can call you or send you a message.`}
      >
        <AccountTabs />
      </PageHeader>
      <section className="dh-container py-5">
        {account && (
          <div className="amenity-card text-start mb-4" role="status">
            {account.verified ? (
              <p className="mb-0">
                <VerifiedBadge /> <b className="ms-1">Your account is verified.</b> Buyers see you as a Verified {who.toLowerCase()}.
              </p>
            ) : (
              <p className="mb-0">
                <b>Waiting for verification.</b> Our team checks your details{account.type === 'agent' ? ' and RERA number' : ''}, then
                marks you Verified. Until then buyers see that you are not verified yet.
              </p>
            )}
          </div>
        )}

        <div className="row g-4">
          {items.map((item) => (
            <div key={item._id} className="col-sm-6 col-lg-4 col-xxl-3">
              <PropertyCard property={item}>
                <div className="dh-listing-stats">
                  <Link to="/my-messages" className="btn btn-sm dh-btn-outline w-100">
                    <IoChatbubblesOutline aria-hidden="true" /> {plural(item.messages, 'message')}
                    {item.unreadMessages > 0 && <span className="badge bg-danger ms-2">{item.unreadMessages} new</span>}
                  </Link>
                </div>
              </PropertyCard>
            </div>
          ))}
        </div>

        {loaded && items.length == 0 && (
          <div className="amenity-card dh-empty">
            <span className="dh-icon dh-icon-warm" aria-hidden="true"><IoHomeOutline /></span>
            <h4>No properties are listed under your name yet.</h4>
            <p className="featuredp">
              Tell us about your property through the Contact page. Our team checks it and lists it under your name.
            </p>
            <Link to="/contact" className="dh-btn">Contact Us</Link>
          </div>
        )}
      </section>
    </>
  );
};

export default ListerListings;
