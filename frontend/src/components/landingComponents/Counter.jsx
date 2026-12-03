import React from 'react'
import CountUp from 'react-countup';
import { FaBuilding, FaKey, FaHandshake, FaMapLocationDot } from 'react-icons/fa6';

// Live numbers from /api/site-stats (loaded by the home page), on a
// gradient band.
const Counter = ({ stats }) => {
  const items = [
    { icon: <FaBuilding />, value: stats?.totalProperties, label: 'Properties Listed' },
    { icon: <FaKey />, value: stats?.availableProperties, label: 'Available Now' },
    { icon: <FaHandshake />, value: stats?.dealsCompleted, label: 'Sold & Rented' },
    { icon: <FaMapLocationDot />, value: stats?.locations, label: 'Locations' },
  ];

  return (
    <section className="dh-section-tight">
      <div className="dh-container">
        <div className="dh-stats" data-aos="fade-up">
          <div className="row g-4">
            {items.map((item) => (
              <div key={item.label} className="col-6 col-md-3">
                <div className="dh-stat">
                  <span className="dh-icon" aria-hidden="true">{item.icon}</span>
                  <p className="counter-number">
                    {stats ? <CountUp start={0} duration={2} end={item.value ?? 0} /> : '–'}
                  </p>
                  <p className="counter-text">{item.label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

export default Counter
