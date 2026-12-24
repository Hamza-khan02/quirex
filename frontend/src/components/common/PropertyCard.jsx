import React from 'react';
import { Link } from 'react-router-dom';
import { IoLocationOutline } from 'react-icons/io5';
import { FaArrowRight } from 'react-icons/fa6';
import { HiStar } from 'react-icons/hi2';
import { MdVerified } from 'react-icons/md';
import { listerTitle } from '../../config/lister';
import StarRating from './StarRating';
import WishlistButton from './WishlistButton';
import CompareButton from './CompareButton';
import PropertyFacts from './PropertyFacts';
import { getImageUrl } from '../../config/api';
import { PROPERTY_TYPES, LISTING_TYPES, STATUS_LABELS, labelFor, formatPrice, formatPlace } from '../../config/property';
import RupeePrice from './RupeePrice';

// One property in a grid. `children` is the action area at the bottom
// (Buy/Rent button for visitors and users, Edit/Delete for admins).
// `onWishlistChange(saved)` runs when the heart is toggled.
const PropertyCard = ({ property, children, onWishlistChange }) => {
  const detailPath = `/property/${property._id}`;
  const isRent = property.listingType === 'rent';
  return (
    <article className="card dh-pcard">
      <div className="dh-pcard-media">
        <Link to={detailPath} tabIndex={-1} aria-hidden="true">
          <img src={getImageUrl(property.pic)} alt="" loading="lazy" />
        </Link>
        <div className="dh-pcard-badges">
          {property.featured && (
            <span className="dh-chip dh-chip-featured"><HiStar aria-hidden="true" />Featured</span>
          )}
          <span className={`dh-chip ${isRent ? 'dh-chip-rent' : ''}`}>{labelFor(LISTING_TYPES, property.listingType)}</span>
          {property.status && property.status !== 'available' && (
            <span className="dh-chip dh-chip-dark">{STATUS_LABELS[property.status]}</span>
          )}
        </div>
        <span className="dh-pcard-type">{labelFor(PROPERTY_TYPES, property.propertyType)}</span>
        <WishlistButton property={property} onChange={onWishlistChange} />
        <CompareButton property={property} />
      </div>

      <div className="card-body">
        <h3 className="card-title">
          <Link to={detailPath}>{property.title}</Link>
        </h3>
        <p className="dh-pcard-location"><IoLocationOutline aria-hidden="true" />{formatPlace(property)}</p>
        {property.lister && (
          <p className="dh-pcard-lister">
            {property.lister.verified && <MdVerified aria-hidden="true" />}
            <span>{listerTitle(property.lister)}</span> · <b>{property.lister.name}</b>
          </p>
        )}
        {property.rating?.count > 0 && (
          <p className="small mb-2">
            <StarRating value={property.rating.average} /> <span className="featuredp">({property.rating.count})</span>
          </p>
        )}
        {property.pendingRequests > 0 && (
          <Link to="/admin-requests" className="badge bg-warning text-decoration-none align-self-start mb-2">
            {property.pendingRequests} pending request{property.pendingRequests > 1 ? 's' : ''}
          </Link>
        )}
        <PropertyFacts property={property} />
        <div className="dh-pcard-foot">
          <p className="dh-price">
            {formatPrice(property.price, property.listingType)}
            <RupeePrice price={property.price} listingType={property.listingType} />
          </p>
          <Link to={detailPath} className="dh-pcard-more" aria-label={`View details of ${property.title}`}>
            Details <span aria-hidden="true"><FaArrowRight /></span>
          </Link>
        </div>
        <div className="dh-pcard-actions">{children}</div>
      </div>
    </article>
  );
};

export default PropertyCard;
