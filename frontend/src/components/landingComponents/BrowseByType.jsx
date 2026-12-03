import React from 'react'
import { Link } from 'react-router-dom';
import { FaBuilding, FaStore } from 'react-icons/fa';
import { FaHouse, FaMapLocationDot, FaArrowRight } from 'react-icons/fa6';

const TYPES = [
  { value: 'house', label: 'Houses', icon: <FaHouse />, tone: '' },
  { value: 'flat', label: 'Flats', icon: <FaBuilding />, tone: 'dh-icon-warm' },
  { value: 'shop', label: 'Shops', icon: <FaStore />, tone: '' },
  { value: 'land', label: 'Land', icon: <FaMapLocationDot />, tone: 'dh-icon-warm' },
];

// One card per property type with its live count, linking to the filtered list.
const BrowseByType = ({ stats }) => {
  return (
    <section id="browse-by-type" className="dh-section">
      <div className="dh-container">
        <div className="dh-section-head">
          <p className="dh-eyebrow">Categories</p>
          <h2 className="dh-title">Browse by Type</h2>
          <p className="dh-lead">From family houses to commercial shops, pick a category to see every matching listing.</p>
        </div>
        <div className="row g-4">
          {TYPES.map((type) => {
            const count = stats?.byType?.[type.value];
            return (
              <div key={type.value} className="col-6 col-lg-3" data-aos="fade-up">
                <Link to={`/property?propertyType=${type.value}`} className="text-decoration-none text-reset d-block h-100">
                  <div className="amenity-card dh-type-card">
                    <span className="dh-type-go" aria-hidden="true"><FaArrowRight /></span>
                    <span className={`dh-icon ${type.tone}`} aria-hidden="true">{type.icon}</span>
                    <h5 className="fw-semibold mb-1">{type.label}</h5>
                    <p className="featuredp mb-0">
                      {count === undefined ? '…' : `${count} ${count === 1 ? 'property' : 'properties'}`}
                    </p>
                  </div>
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  )
}

export default BrowseByType
