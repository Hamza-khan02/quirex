import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IoHeartOutline } from 'react-icons/io5';
import NavBar from '../landingComponents/NavBar';
import PropertyCard from '../common/PropertyCard';
import BuyButton from '../common/BuyButton';
import PageHeader from '../common/PageHeader';
import AccountTabs from '../common/AccountTabs';
import { api } from '../../config/api';

const UserWishlist = () => {
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const response = await api.get('/api/wishlist');
    if (response?.data?.code == 200) setItems(response.data.data);
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Un-hearting a property removes it from this page straight away.
  const handleWishlistChange = (propertyId) => (saved) => {
    if (!saved) setItems((previous) => previous.filter((item) => item._id !== propertyId));
  };

  return (
    <>
      <NavBar />
      <PageHeader eyebrow="Saved" title="My Wishlist" subtitle="Homes you have saved. Tap the heart again to remove one.">
        <AccountTabs />
      </PageHeader>
      <section className="dh-container py-5">
        <div className="row g-4">
          {items.map((item) => (
            <div key={item._id} className="col-sm-6 col-lg-4 col-xxl-3">
              <PropertyCard property={item} onWishlistChange={handleWishlistChange(item._id)}>
                <BuyButton property={item} onBought={load} className="w-100" />
              </PropertyCard>
            </div>
          ))}
        </div>
        {loaded && items.length == 0 && (
          <div className="amenity-card dh-empty">
            <span className="dh-icon dh-icon-warm" aria-hidden="true"><IoHeartOutline /></span>
            <h4>Your wishlist is empty.</h4>
            <p className="featuredp">Tap the heart on any property to save it here.</p>
            <Link to="/user-property" className="dh-btn">Browse Properties</Link>
          </div>
        )}
      </section>
    </>
  );
};

export default UserWishlist;
