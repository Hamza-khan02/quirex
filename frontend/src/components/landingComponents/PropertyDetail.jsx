import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { IoBedOutline, IoLocationOutline, IoHomeOutline } from 'react-icons/io5';
import { LuBath } from 'react-icons/lu';
import { BiArea } from 'react-icons/bi';
import { FaArrowLeft } from 'react-icons/fa6';
import NavBar from './NavBar';
import PropertyReviews from './PropertyReviews';
import BuyButton from '../common/BuyButton';
import StarRating from '../common/StarRating';
import WishlistButton from '../common/WishlistButton';
import { api, getImageUrl } from '../../config/api';
import { getUser } from '../../config/auth';
import { PROPERTY_TYPES, LISTING_TYPES, STATUS_LABELS, labelFor, formatPrice } from '../../config/property';

const backPathFor = (user) => {
  if (user?.userType === 'admin') return '/admin-list';
  if (user?.userType === 'user') return '/user-property';
  return '/property';
};

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const PropertyDetail = () => {
  const { id } = useParams();
  const user = getUser();
  const [property, setProperty] = useState(null);
  const [notFound, setNotFound] = useState(false);

  const fetchProperty = useCallback(async () => {
    const response = await api.get(`/api/property/${id}`);
    if (response?.data?.code == 200) {
      setProperty(response.data.data);
      setNotFound(false);
    } else {
      setNotFound(true);
    }
  }, [id]);

  useEffect(() => {
    fetchProperty();
  }, [fetchProperty]);

  const facts = property ? [
    property.bedrooms > 0 && { key: 'bed', icon: <IoBedOutline />, text: plural(property.bedrooms, 'Bedroom') },
    property.bathrooms > 0 && { key: 'bath', icon: <LuBath />, text: plural(property.bathrooms, 'Bathroom') },
    property.area > 0 && { key: 'area', icon: <BiArea />, text: `${property.area.toLocaleString('en-US')} sq ft` },
    { key: 'type', icon: <IoHomeOutline />, text: labelFor(PROPERTY_TYPES, property.propertyType) },
  ].filter(Boolean) : [];

  return (
    <>
      <NavBar />
      <div className="dh-container dh-detail pb-5">
        {notFound && (
          <div className="amenity-card dh-empty">
            <span className="dh-icon" aria-hidden="true"><IoHomeOutline /></span>
            <h2 className="h4">Property not found</h2>
            <Link to={backPathFor(user)} className="dh-btn mt-3">Back to properties</Link>
          </div>
        )}

        {!notFound && !property && <p className="text-center py-5 featuredp">Loading...</p>}

        {!notFound && property && (
          <>
            <ol className="dh-breadcrumb" aria-label="Breadcrumb">
              <li><Link to="/">Home</Link></li>
              <li><Link to={backPathFor(user)}>Properties</Link></li>
              <li aria-current="page">{property.title}</li>
            </ol>

            <div className="dh-detail-grid">
              <div className="dh-detail-media">
                <img src={getImageUrl(property.pic)} alt={property.title} />
                <div className="dh-pcard-badges">
                  <span className={`dh-chip ${property.listingType === 'rent' ? 'dh-chip-rent' : ''}`}>{labelFor(LISTING_TYPES, property.listingType)}</span>
                  <span className="dh-chip dh-chip-plain">{labelFor(PROPERTY_TYPES, property.propertyType)}</span>
                  {property.status !== 'available' && <span className="dh-chip dh-chip-dark">{STATUS_LABELS[property.status]}</span>}
                </div>
              </div>

              <aside className="dh-detail-panel dh-glass">
                <div className="d-flex justify-content-between align-items-start gap-3">
                  <h1>{property.title}</h1>
                  <WishlistButton property={property} className="flex-shrink-0" />
                </div>
                <p className="dh-detail-location"><IoLocationOutline aria-hidden="true" />{property.location}</p>
                <p className="mb-0 small">
                  {property.rating?.count > 0 ? (
                    <>
                      <StarRating value={property.rating.average} />{' '}
                      <span className="featuredp">{property.rating.average} ({property.rating.count} {property.rating.count === 1 ? 'review' : 'reviews'})</span>
                    </>
                  ) : (
                    <span className="featuredp">No reviews yet</span>
                  )}
                </p>
                {property.pendingRequests > 0 && (
                  <Link to="/admin-requests" className="badge bg-warning text-decoration-none mt-2">
                    {property.pendingRequests} pending request{property.pendingRequests > 1 ? 's' : ''}
                  </Link>
                )}

                <div className="dh-detail-price">
                  <small>{property.listingType === 'rent' ? 'Monthly rent' : 'Price'}</small>
                  <strong>{formatPrice(property.price, property.listingType)}</strong>
                </div>

                <ul className="dh-detail-facts">
                  {facts.map((fact) => (
                    <li key={fact.key}><span className="dh-icon dh-icon-sm" aria-hidden="true">{fact.icon}</span>{fact.text}</li>
                  ))}
                </ul>

                <div className="dh-detail-actions">
                  <BuyButton property={property} onBought={fetchProperty} />
                  {user?.userType === 'admin' ? (
                    <Link to={`/admin-edit/${property._id}`} className="dh-btn">Edit Property</Link>
                  ) : (
                    <Link to={`/contact?property=${property._id}`} className="dh-btn">Enquire About This Property</Link>
                  )}
                </div>

                <Link to={backPathFor(user)} className="dh-back-link"><FaArrowLeft aria-hidden="true" /> Back to properties</Link>
              </aside>
            </div>

            <section className="amenity-card dh-detail-body">
              <h2>About this property</h2>
              <p>{property.description}</p>
            </section>

            <PropertyReviews propertyId={property._id} onChange={fetchProperty} />
          </>
        )}
      </div>
    </>
  );
};

export default PropertyDetail;
