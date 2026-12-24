import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaCheck } from 'react-icons/fa';
import { FaScaleBalanced } from 'react-icons/fa6';
import { IoCloseOutline } from 'react-icons/io5';
import NavBar from './NavBar';
import PageHeader from '../common/PageHeader';
import StarRating from '../common/StarRating';
import { AmenityIcon } from '../common/Amenities';
import { api, getImageUrl } from '../../config/api';
import { getUser } from '../../config/auth';
import { MAX_COMPARE, clearCompare, removeFromCompare, useCompareIds } from '../../config/compare';
import { AMENITIES, LISTING_TYPES, PROPERTY_TYPES, STATUS_LABELS, formatPrice, formatPlace, labelFor } from '../../config/property';
import RupeePrice from '../common/RupeePrice';
import { listerTitle } from '../../config/lister';
import { SITE } from '../../config/site';

const listPathFor = (user) => {
  if (user?.userType === 'admin') return '/admin-list';
  if (user?.userType === 'user') return '/user-property';
  return '/property';
};

const pricePerSqFt = (p) => (p.area > 0 ? p.price / p.area : undefined);

// The rows of the table. `value` and `best` ("min" or "max") mark the best
// property in a row; `sameListing` rows only do that when every property is
// for sale, or every one is for rent, since a price and a rent don't compare.
const ROWS = [
  {
    label: 'Price',
    render: (p) => <>{formatPrice(p.price, p.listingType)}<RupeePrice price={p.price} listingType={p.listingType} /></>,
    value: (p) => p.price,
    best: 'min',
    sameListing: true,
  },
  {
    label: 'Price per sq ft',
    render: (p) => (pricePerSqFt(p) === undefined ? '–' : <>{formatPrice(Math.round(pricePerSqFt(p)))}<RupeePrice price={pricePerSqFt(p)} /></>),
    value: pricePerSqFt,
    best: 'min',
    sameListing: true,
  },
  { label: 'Listing', render: (p) => labelFor(LISTING_TYPES, p.listingType) },
  { label: 'Type', render: (p) => labelFor(PROPERTY_TYPES, p.propertyType) },
  { label: 'Status', render: (p) => STATUS_LABELS[p.status] ?? p.status },
  { label: 'Bedrooms', render: (p) => p.bedrooms || '–', value: (p) => p.bedrooms || undefined, best: 'max' },
  { label: 'Bathrooms', render: (p) => p.bathrooms || '–', value: (p) => p.bathrooms || undefined, best: 'max' },
  { label: 'Area', render: (p) => (p.area > 0 ? `${p.area.toLocaleString('en-US')} sq ft` : '–'), value: (p) => (p.area > 0 ? p.area : undefined), best: 'max' },
  { label: 'Location', render: (p) => formatPlace(p, { full: true }) },
  // The owner or agent, and whether our team has verified them.
  { label: 'Listed by', render: (p) => (p.lister ? `${p.lister.name} (${listerTitle(p.lister)})` : `${SITE.name} team`) },
  {
    label: 'Rating',
    render: (p) => (p.rating?.count > 0
      ? <><StarRating value={p.rating.average} /> <span className="featuredp small">{p.rating.average} ({p.rating.count})</span></>
      : <span className="featuredp">No reviews</span>),
    value: (p) => (p.rating?.count > 0 ? p.rating.average : undefined),
    best: 'max',
  },
  { label: 'Photos', render: (p) => 1 + (p.gallery?.length ?? 0) },
];

// Ids of the properties with the best value in a row, or none when fewer than
// two properties have a value or they are all equal.
const bestIds = (row, items) => {
  if (!row.best) return [];
  if (row.sameListing && new Set(items.map((p) => p.listingType)).size > 1) return [];
  const scored = items.map((p) => ({ id: p._id, value: row.value(p) })).filter((s) => s.value !== undefined);
  if (scored.length < 2) return [];
  const values = scored.map((s) => s.value);
  const target = row.best === 'min' ? Math.min(...values) : Math.max(...values);
  if (values.every((v) => v === target)) return [];
  return scored.filter((s) => s.value === target).map((s) => s.id);
};

// Up to three properties side by side. The best value in each row is
// highlighted, and amenities show which property has which.
const Compare = () => {
  const user = getUser();
  const ids = useCompareIds();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const key = ids.join(',');

  useEffect(() => {
    if (!key) {
      setLoaded(true);
      return undefined;
    }
    let stale = false;
    api.get(`/api/property-batch?ids=${key}`).then((response) => {
      if (stale) return;
      if (response?.data?.code == 200) {
        const list = response.data.data;
        setItems(list);
        // Drop properties that were deleted since they were picked.
        const missing = key.split(',').filter((id) => !list.some((p) => p._id === id));
        if (missing.length) removeFromCompare(missing);
      }
      setLoaded(true);
    });
    return () => {
      stale = true;
    };
  }, [key]);

  // Removing a property updates the table at once, without a new request.
  const shown = items.filter((p) => ids.includes(p._id));
  const amenityRows = AMENITIES.filter((a) => shown.some((p) => p.amenities?.includes(a.value)));

  return (
    <>
      <NavBar />
      <PageHeader eyebrow="Compare" title="Compare Properties" subtitle={`Up to ${MAX_COMPARE} properties side by side. The best value in each row is highlighted.`}>
        {shown.length > 0 && (
          <button type="button" onClick={clearCompare} className="dh-btn dh-btn-glass mt-4">Clear All</button>
        )}
      </PageHeader>

      <section className="dh-container py-5">
        {loaded && shown.length === 0 && (
          <div className="amenity-card dh-empty">
            <span className="dh-icon" aria-hidden="true"><FaScaleBalanced /></span>
            <h2 className="h4">Nothing to compare yet</h2>
            <p className="featuredp">Press <b>Compare</b> on any property to add it here.</p>
            <Link to={listPathFor(user)} className="dh-btn mt-2">Browse Properties</Link>
          </div>
        )}

        {shown.length > 0 && (
          <>
            {shown.length < 2 && (
              <p className="dh-compare-note">Add one or two more properties to see them side by side.</p>
            )}
            <div className="table-responsive dh-compare-wrap">
              <table className="dh-compare-table" style={{ '--dh-compare-cols': shown.length }}>
                <thead>
                  <tr>
                    <td />
                    {shown.map((p) => (
                      <th key={p._id} scope="col">
                        <div className="dh-compare-head">
                          <button type="button" className="dh-compare-remove" onClick={() => removeFromCompare([p._id])} aria-label={`Remove ${p.title} from compare`}>
                            <IoCloseOutline aria-hidden="true" />
                          </button>
                          <Link to={`/property/${p._id}`} tabIndex={-1} aria-hidden="true">
                            <img src={getImageUrl(p.pic)} alt="" />
                          </Link>
                          <Link to={`/property/${p._id}`} className="dh-compare-title">{p.title}</Link>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((row) => {
                    const best = bestIds(row, shown);
                    return (
                      <tr key={row.label}>
                        <th scope="row">{row.label}</th>
                        {shown.map((p) => (
                          <td key={p._id} className={best.includes(p._id) ? 'is-best' : ''}>
                            {row.render(p)}
                            {best.includes(p._id) && <span className="dh-best-tag">Best</span>}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                  {amenityRows.length > 0 && (
                    <tr className="dh-compare-group">
                      <th scope="row" colSpan={shown.length + 1}>Amenities</th>
                    </tr>
                  )}
                  {amenityRows.map((amenity) => (
                    <tr key={amenity.value}>
                      <th scope="row"><span className="dh-compare-amenity"><AmenityIcon name={amenity.value} />{amenity.label}</span></th>
                      {shown.map((p) => (
                        <td key={p._id}>
                          {p.amenities?.includes(amenity.value)
                            ? <span className="dh-yes"><FaCheck aria-hidden="true" /><span className="visually-hidden">Yes</span></span>
                            : <span className="dh-no"><span aria-hidden="true">–</span><span className="visually-hidden">No</span></span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
};

export default Compare;
