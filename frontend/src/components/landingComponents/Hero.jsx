import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GoArrowUpRight } from 'react-icons/go';
import { IoSearch, IoLocationOutline, IoHomeOutline, IoPricetagOutline } from 'react-icons/io5';
import PropertyFacts from '../common/PropertyFacts';
import { api, getImageUrl } from '../../config/api';
import { SITE } from '../../config/site';
import { PROPERTY_TYPES, LISTING_TYPES, labelFor, formatPrice, formatPlace } from '../../config/property';
import RupeePrice from '../common/RupeePrice';

// Price choices for the search panel. Sale prices and monthly rents are on
// very different scales, so each mode has its own list.
const PRICE_RANGES = {
  sale: [
    { label: 'Under $100K', max: 100000 },
    { label: '$100K – $250K', min: 100000, max: 250000 },
    { label: '$250K – $500K', min: 250000, max: 500000 },
    { label: '$500K – $1M', min: 500000, max: 1000000 },
    { label: 'Over $1M', min: 1000000 },
  ],
  rent: [
    { label: 'Under $500/mo', max: 500 },
    { label: '$500 – $1,000/mo', min: 500, max: 1000 },
    { label: '$1,000 – $2,000/mo', min: 1000, max: 2000 },
    { label: 'Over $2,000/mo', min: 2000 },
  ],
};

const EMPTY = { q: '', location: '', propertyType: '', price: '' };

// The home page's opening section: the brand photo, the headline, the
// search panel and the newest listing floating beside them.
// `stats` comes from /api/site-stats.
const Hero = ({ stats }) => {
  const navigate = useNavigate();
  const [latest, setLatest] = useState([]);
  const [mode, setMode] = useState('sale');
  const [values, setValues] = useState(EMPTY);

  useEffect(() => {
    api.get('/api/property-list?limit=3').then((response) => {
      if (response?.data?.code == 200) setLatest(response.data.data.items);
    });
  }, []);

  const update = (event) => setValues((previous) => ({ ...previous, [event.target.name]: event.target.value }));

  const switchMode = (next) => {
    setMode(next);
    // The chosen range belongs to the other mode's list.
    setValues((previous) => ({ ...previous, price: '' }));
  };

  const search = (event) => {
    event.preventDefault();
    const query = new URLSearchParams({ listingType: mode });
    for (const field of ['q', 'location']) {
      if (values[field].trim()) query.set(field, values[field].trim());
    }
    if (values.propertyType) query.set('propertyType', values.propertyType);
    const range = PRICE_RANGES[mode][values.price];
    if (range?.min !== undefined) query.set('minPrice', String(range.min));
    if (range?.max !== undefined) query.set('maxPrice', String(range.max));
    navigate(`/property?${query}`);
  };

  const featured = latest[0];
  const total = stats?.totalProperties ?? 0;

  return (
    <section className="dh-hero-wrap">
      <div className="dh-hero" style={{ '--hero-image': `url("${SITE.heroImage}")` }}>
        <div className="dh-hero-inner">
          <div className="dh-hero-copy">
            <p className="dh-eyebrow dh-eyebrow-light">Modern living</p>
            <h1>Find Your<br /> <span className="dh-gradient-text">Dream Home</span></h1>
            <p>Discover exceptional homes designed around your lifestyle.</p>
            {total > 0 && (
              <div className="dh-stat-chip dh-hero-proof">
                <div className="dh-stat-chip-thumbs">
                  {latest.map((item) => <img key={item._id} src={getImageUrl(item.pic)} alt="" />)}
                </div>
                <div>
                  <b>{total.toLocaleString('en-US')} {total === 1 ? 'home' : 'homes'} listed</b>
                  <small>in {stats.locations} {stats.locations === 1 ? 'location' : 'locations'}</small>
                </div>
              </div>
            )}
          </div>

          <form className="dh-search" onSubmit={search} aria-label="Search homes">
            <div className="dh-search-tabs" role="group" aria-label="Buy or rent">
              <button type="button" aria-pressed={mode === 'sale'} onClick={() => switchMode('sale')}>Buy</button>
              <button type="button" aria-pressed={mode === 'rent'} onClick={() => switchMode('rent')}>Rent</button>
            </div>
            <div className="dh-search-panel">
              <label className="dh-search-field dh-search-field-wide">
                <span><IoSearch aria-hidden="true" /> Search for homes</span>
                <input name="q" value={values.q} onChange={update} placeholder="Title, feature or keyword" />
              </label>
              <label className="dh-search-field">
                <span><IoLocationOutline aria-hidden="true" /> Location</span>
                <input name="location" value={values.location} onChange={update} placeholder="Any city" />
              </label>
              <label className="dh-search-field">
                <span><IoHomeOutline aria-hidden="true" /> Property Type</span>
                <select name="propertyType" value={values.propertyType} onChange={update}>
                  <option value="">Any type</option>
                  {PROPERTY_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                </select>
              </label>
              <label className="dh-search-field">
                <span><IoPricetagOutline aria-hidden="true" /> Price Range</span>
                <select name="price" value={values.price} onChange={update}>
                  <option value="">Any price</option>
                  {PRICE_RANGES[mode].map((range, index) => <option key={range.label} value={index}>{range.label}</option>)}
                </select>
              </label>
              <button type="submit" className="dh-search-submit">
                <IoSearch aria-hidden="true" /> Search
              </button>
            </div>
          </form>

          {featured && (
            <div className="dh-hero-float">
              <article className="dh-listing-card" aria-label="Newest listing">
                <div className="dh-listing-card-media">
                  <img src={getImageUrl(featured.pic)} alt="" />
                  <span className={`dh-chip ${featured.listingType === 'rent' ? 'dh-chip-rent' : ''}`}>
                    New · {labelFor(LISTING_TYPES, featured.listingType)}
                  </span>
                </div>
                <div className="dh-listing-card-body">
                  <h3>{featured.title}</h3>
                  <p className="dh-listing-card-location"><IoLocationOutline aria-hidden="true" /> {formatPlace(featured)}</p>
                  <PropertyFacts property={featured} />
                  <div className="dh-listing-card-foot">
                    <p className="dh-price">
                      {formatPrice(featured.price, featured.listingType)}
                      <RupeePrice price={featured.price} listingType={featured.listingType} />
                    </p>
                    <Link to={`/property/${featured._id}`} className="dh-round-link" aria-label={`View details of ${featured.title}`}>
                      <GoArrowUpRight />
                    </Link>
                  </div>
                </div>
              </article>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default Hero;
