import React from 'react'
import { Link, useLocation } from "react-router-dom";
import { FaArrowRight } from 'react-icons/fa6';
import { IoSearch } from 'react-icons/io5';
import NavBar from './NavBar';
import BuyButton from '../common/BuyButton';
import PropertyCard from '../common/PropertyCard';
import PropertyFilters from '../common/PropertyFilters';
import Pagination from '../common/Pagination';
import PageHeader from '../common/PageHeader';
import AccountTabs from '../common/AccountTabs';
import { usePropertySearch } from '../common/usePropertySearch';
import { getUser } from '../../config/auth';

const FEATURED_QUERY = 'limit=8';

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

// The property listing. With `featured` (home page) it shows the newest
// eight properties without filters; otherwise it has search, filters and
// pages, all kept in the URL.
const Property = ({ featured = false }) => {
  const location = useLocation();
  const { items, total, page, pages, loaded, searchParams, setSearchParams, setPage, refresh } =
    usePropertySearch(featured ? FEATURED_QUERY : undefined);

  if (featured) {
    return (
      <section className="dh-section">
        <div className="dh-container">
          <div className="dh-section-head-row">
            <div>
              <p className="dh-eyebrow">Properties</p>
              <h2 className="dh-title">Featured Properties</h2>
              <p className="dh-lead mb-0">Hand-picked homes, newest first, with real photos and clear prices.</p>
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
        {loaded && <p className="dh-results-count">{total} {total === 1 ? 'property' : 'properties'} found</p>}

        <div className="py-3">
          <PropertyGrid items={items} refresh={refresh} columns="col-sm-6 col-lg-4 col-xxl-3" />
        </div>
        {loaded && items.length == 0 && (
          <div className="amenity-card dh-empty">
            <span className="dh-icon" aria-hidden="true"><IoSearch /></span>
            <h4>No properties match your search.</h4>
            <p className="featuredp mb-0">Try a wider price range or another location.</p>
          </div>
        )}

        <Pagination page={page} pages={pages} onChange={setPage} />
      </section>
    </>
  )
}

export default Property
