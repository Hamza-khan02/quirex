import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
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
import PropertyGallery from '../common/PropertyGallery';
import EmiCalculator from '../common/EmiCalculator';
import ScheduleVisit from '../common/ScheduleVisit';
import CompareButton from '../common/CompareButton';
import AmenityList from '../common/Amenities';
import RecentlyViewed from '../common/RecentlyViewed';
import ListedBy from '../common/ListedBy';
import ContactLister from '../common/ContactLister';
import PriceEstimate from '../common/PriceEstimate';
import PlannerPromo from '../common/PlannerPromo';
import { api } from '../../config/api';
import { getUser, propertiesPathFor } from '../../config/auth';
import { recordView } from '../../config/recent';
import { PROPERTY_TYPES, LISTING_TYPES, STATUS_LABELS, labelFor, formatPrice, formatPlace } from '../../config/property';
import RupeePrice from '../common/RupeePrice';
import { directionsUrl, openStreetMapUrl, pointNote } from '../../config/map';

// Leaflet loads with the first map a visitor sees.
const PlaceMap = lazy(() => import('../map/PlaceMap'));

// Where the property is: its address and a map, with links to get there.
const PropertyLocation = ({ property }) => {
  const point = property.mapPoint;
  return (
    <section className="amenity-card dh-detail-body" aria-labelledby="property-location">
      <h2 id="property-location">Location</h2>
      <p className="dh-detail-address"><IoLocationOutline aria-hidden="true" />{formatPlace(property, { full: true })}</p>
      {point ? (
        <>
          <Suspense fallback={<div className="dh-map dh-map-md dh-map-loading">Loading the map…</div>}>
            <PlaceMap point={point} title={property.title} />
          </Suspense>
          {point.approximate && (
            <p className="form-text mb-0 mt-2">
              The exact spot isn't marked yet: the map shows {pointNote(point, property)}. Ask us for the address.
            </p>
          )}
          <div className="dh-map-links">
            <a href={directionsUrl(point)} target="_blank" rel="noopener noreferrer">
              {point.approximate ? 'Directions to the area' : 'Get directions'} (Google Maps)
            </a>
            <a href={openStreetMapUrl(point)} target="_blank" rel="noopener noreferrer">View on OpenStreetMap</a>
          </div>
        </>
      ) : (
        <p className="featuredp mb-0">The map will appear once the property's city or pincode is added.</p>
      )}
    </section>
  );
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

  // Remember the property for the Recently Viewed list.
  const loadedId = property?._id;
  useEffect(() => {
    if (loadedId) recordView(loadedId);
  }, [loadedId]);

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
            <Link to={propertiesPathFor(user)} className="dh-btn mt-3">Back to properties</Link>
          </div>
        )}

        {!notFound && !property && <p className="text-center py-5 featuredp">Loading...</p>}

        {!notFound && property && (
          <>
            <ol className="dh-breadcrumb" aria-label="Breadcrumb">
              <li><Link to="/">Home</Link></li>
              <li><Link to={propertiesPathFor(user)}>Properties</Link></li>
              <li aria-current="page">{property.title}</li>
            </ol>

            <div className="dh-detail-grid">
              <PropertyGallery key={property._id} photos={[property.pic, ...(property.gallery ?? [])].filter(Boolean)} title={property.title}>
                <div className="dh-pcard-badges">
                  <span className={`dh-chip ${property.listingType === 'rent' ? 'dh-chip-rent' : ''}`}>{labelFor(LISTING_TYPES, property.listingType)}</span>
                  <span className="dh-chip dh-chip-plain">{labelFor(PROPERTY_TYPES, property.propertyType)}</span>
                  {property.status !== 'available' && <span className="dh-chip dh-chip-dark">{STATUS_LABELS[property.status]}</span>}
                </div>
              </PropertyGallery>

              <aside className="dh-detail-panel dh-glass">
                <div className="d-flex justify-content-between align-items-start gap-3">
                  <h1>{property.title}</h1>
                  <WishlistButton property={property} className="flex-shrink-0" />
                </div>
                <p className="dh-detail-location"><IoLocationOutline aria-hidden="true" />{formatPlace(property, { full: true })}</p>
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
                  <RupeePrice price={property.price} listingType={property.listingType} note />
                </div>

                <ul className="dh-detail-facts">
                  {facts.map((fact) => (
                    <li key={fact.key}><span className="dh-icon dh-icon-sm" aria-hidden="true">{fact.icon}</span>{fact.text}</li>
                  ))}
                </ul>

                <div className="dh-detail-actions">
                  <BuyButton property={property} onBought={fetchProperty} />
                  {user?.userType === 'admin' && (
                    <Link to={`/admin-edit/${property._id}`} className="dh-btn">Edit Property</Link>
                  )}
                  {/* Questions about the team's own listings go through the
                      Contact page; owners and agents are reached below. */}
                  {user?.userType !== 'admin' && !property.lister && (
                    <Link to={`/contact?property=${property._id}`} className="dh-btn">Enquire About This Property</Link>
                  )}
                  <CompareButton property={property} variant="detail" />
                </div>

                <ListedBy property={property} />

                <Link to={propertiesPathFor(user)} className="dh-back-link"><FaArrowLeft aria-hidden="true" /> Back to properties</Link>
              </aside>
            </div>

            <section className="amenity-card dh-detail-body">
              <h2>About this property</h2>
              <p>{property.description}</p>
              {property.amenities?.length > 0 && (
                <>
                  <h3 className="dh-amenities-title">Amenities</h3>
                  <AmenityList amenities={property.amenities} />
                </>
              )}
            </section>

            <PropertyLocation property={property} />

            {(property.listingType === 'sale' || !property.isSold) && (
              <div className="dh-detail-tools">
                {/* Whether the price is fair matters only while it is for sale or rent. */}
                {!property.isSold && <PriceEstimate key={`estimate-${property._id}`} property={property} />}
                {property.listingType === 'sale' && <EmiCalculator price={property.price} />}
                <ScheduleVisit property={property} />
                <ContactLister key={property._id} property={property} />
                <PlannerPromo property={property} />
              </div>
            )}

            <PropertyReviews propertyId={property._id} onChange={fetchProperty} />

            <RecentlyViewed key={property._id} excludeId={property._id} />
          </>
        )}
      </div>
    </>
  );
};

export default PropertyDetail;
