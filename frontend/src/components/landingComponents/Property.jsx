import React, { Suspense, lazy, useEffect, useState } from 'react'
import { Link, useLocation } from "react-router-dom";
import { FaArrowRight } from 'react-icons/fa6';
import { IoSearch, IoGridOutline, IoMapOutline } from 'react-icons/io5';
import NavBar from './NavBar';
import BuyButton from '../common/BuyButton';
import PropertyCard from '../common/PropertyCard';
import PropertyFilters from '../common/PropertyFilters';
import Pagination from '../common/Pagination';
import PageHeader from '../common/PageHeader';
import AccountTabs from '../common/AccountTabs';
import RecentlyViewed from '../common/RecentlyViewed';
import { usePropertySearch } from '../common/usePropertySearch';
import { getUser } from '../../config/auth';
import { api } from '../../config/api';

// Leaflet loads only when a visitor opens the map.
const PropertiesMap = lazy(() => import('../map/PropertiesMap'));

// Properties the admin featured come first (most recently featured first),
// then the newest ones fill the rest of the eight.
const FEATURED_QUERY = 'sort=featured&limit=8';

const PropertyGrid = ({ items, refresh, columns }) => (
  <div className="row g-4">
    {items.map((item) => (
      <div key={item._id} className={columns}>
        <PropertyCard property={item}>
          <BuyButton property={item} onBought={refresh} className="w-100" />
        </PropertyCard>
      </div>
    ))}
  </div>
);

// The matches of the page's search for the map, from /api/property-map:
// { items, total, unplaced, limited }, or null while they load.
const useMapResults = (enabled, searchParams) => {
  const params = new URLSearchParams(searchParams);
  params.delete('page');
  params.delete('view');
  const key = params.toString();
  const [result, setResult] = useState({ key: null });
  useEffect(() => {
    if (!enabled) return undefined;
    let current = true;
    api.get(`/api/property-map?${key}`).then((response) => {
      if (!current) return;
      const data = response?.data?.code == 200 ? response.data.data : { items: [], total: 0, unplaced: 0, limited: false };
      setResult({ key, ...data });
    });
    return () => {
      current = false;
    };
  }, [enabled, key]);
  return enabled && result.key === key ? result : null;
};

const ViewToggle = ({ view, onChange }) => (
  <div className="dh-view-toggle" role="group" aria-label="Show the results as">
    <button type="button" aria-pressed={view === 'list'} onClick={() => onChange('list')}>
      <IoGridOutline aria-hidden="true" /> List
    </button>
    <button type="button" aria-pressed={view === 'map'} onClick={() => onChange('map')}>
      <IoMapOutline aria-hidden="true" /> Map
    </button>
  </div>
);

const MapResults = ({ data }) => (
  <>
    <Suspense fallback={<div className="dh-map dh-map-lg dh-map-loading">Loading the map…</div>}>
      <PropertiesMap items={data?.items ?? []} />
    </Suspense>
    <div className="dh-map-notes">
      <p><span className="dh-map-key">$250K</span>A dashed tag marks the middle of the property's pincode or city, not its exact spot. Select a tag to see the property.</p>
      {data?.unplaced > 0 && (
        <p>
          {data.unplaced} {data.unplaced === 1 ? 'property has' : 'properties have'} no known place and{' '}
          {data.unplaced === 1 ? 'is' : 'are'} only in the list.
        </p>
      )}
      {data?.limited && <p>The map shows the first {data.items.length + data.unplaced} matches. Narrow the search to see the rest.</p>}
    </div>
  </>
);

// The property listing. With `featured` (home page) it shows eight
// properties, featured ones first, without filters; otherwise it has search, filters and
// pages, all kept in the URL.
const Property = ({ featured = false }) => {
  const location = useLocation();
  const { items, total, page, pages, loaded, searchParams, setSearchParams, setPage, refresh } =
    usePropertySearch(featured ? FEATURED_QUERY : undefined);
  const view = !featured && searchParams.get('view') === 'map' ? 'map' : 'list';
  const mapData = useMapResults(view === 'map', searchParams);

  const changeView = (next) => {
    const params = new URLSearchParams(searchParams);
    params.delete('page');
    if (next === 'map') params.set('view', 'map');
    else params.delete('view');
    setSearchParams(params);
  };

  if (featured) {
    return (
      <section className="dh-section">
        <div className="dh-container">
          <div className="dh-section-head-row">
            <div>
              <p className="dh-eyebrow">Properties</p>
              <h2 className="dh-title">Featured Properties</h2>
              <p className="dh-lead mb-0">Hand-picked by our team, then the newest homes, with real photos and clear prices.</p>
            </div>
            {items.length > 0 && (
              <Link to="/property" className="dh-btn dh-btn-glass">View All Properties <FaArrowRight aria-hidden="true" /></Link>
            )}
          </div>
          <PropertyGrid items={items} refresh={refresh} columns="col-sm-6 col-lg-3" />
          {loaded && items.length == 0 && <h4 className='text-center my-4'>No properties yet.</h4>}
        </div>
      </section>
    );
  }

  const isUserArea = location.pathname === '/user-property';
  const user = getUser();

  return (
    <>
      <NavBar />
      {isUserArea ? (
        <PageHeader
          eyebrow="Your dashboard"
          title={user?.name ? `Welcome back, ${user.name}` : 'Find Your Property'}
          subtitle="Search every listing, save favourites and send a request when you find the one."
        >
          <AccountTabs />
        </PageHeader>
      ) : (
        <PageHeader
          variant="photo"
          eyebrow="Properties"
          title="Find Your Property"
          subtitle="Houses, flats, shops and land for sale or rent. Filter by what matters to you."
        />
      )}

      <section className="dh-container dh-overlap pb-5">
        <PropertyFilters searchParams={searchParams} setSearchParams={setSearchParams} />
        <div className="dh-results-bar">
          <p className="dh-results-count">{loaded && `${total} ${total === 1 ? 'property' : 'properties'} found`}</p>
          <ViewToggle view={view} onChange={changeView} />
        </div>

        {view === 'map' ? (
          <div className="py-3">
            <MapResults data={mapData} />
          </div>
        ) : (
          <div className="py-3">
            <PropertyGrid items={items} refresh={refresh} columns="col-sm-6 col-lg-4 col-xxl-3" />
          </div>
        )}
        {loaded && items.length == 0 && (
          <div className="amenity-card dh-empty">
            <span className="dh-icon" aria-hidden="true"><IoSearch /></span>
            <h4>No properties match your search.</h4>
            <p className="featuredp mb-0">Try a wider price range or another location.</p>
          </div>
        )}

        {view === 'list' && <Pagination page={page} pages={pages} onChange={setPage} />}

        <RecentlyViewed />
      </section>
    </>
  )
}

export default Property
