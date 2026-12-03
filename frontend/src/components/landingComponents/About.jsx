import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FaTag, FaRegImages, FaHandshake, FaHeadset } from 'react-icons/fa'
import { FaBullseye, FaEye, FaArrowRight } from 'react-icons/fa6'
import NavBar from './NavBar'
import PageHeader from '../common/PageHeader'
import CtaBand from '../common/CtaBand'
import { api } from '../../config/api'
import { SITE } from '../../config/site'

const REASONS = [
  { icon: <FaTag />, tone: '', title: 'Clear Pricing', text: 'Every listing shows its price up front, with no hidden charges.' },
  { icon: <FaRegImages />, tone: 'dh-icon-warm', title: 'Detailed Listings', text: 'Photos, location, size and a full description for every property.' },
  { icon: <FaHandshake />, tone: '', title: 'Simple Buying', text: 'Send a buy or rent request in a few clicks and follow it from your account.' },
  { icon: <FaHeadset />, tone: 'dh-icon-warm', title: 'Here To Help', text: 'Have a question? Send us a message and our team will reply.' },
];

const About = () => {
  const [stats, setStats] = useState(null);
  useEffect(() => {
    api.get('/api/site-stats').then((response) => {
      if (response?.data?.code == 200) setStats(response.data.data);
    });
  }, []);

  return (
    <>
      <NavBar />
      <PageHeader
        eyebrow="About Us"
        title="Making property simple for everyone"
        subtitle={`${SITE.name} brings clear prices, real photos and complete details together in one calm, easy place.`}
      />

      <section className="dh-section">
        <div className="dh-container">
          <div className="row g-5 align-items-center">
            <div className="col-lg-6" data-aos="fade-right">
              <div className="dh-about-media">
                <img src="/img/9.png" alt={`Homes listed on ${SITE.name}`} />
                {stats?.totalProperties > 0 && (
                  <div className="dh-stat-chip">
                    <span className="dh-icon dh-icon-sm dh-icon-warm" aria-hidden="true"><FaHandshake /></span>
                    <div>
                      <b>{stats.totalProperties} properties listed</b>
                      <small>{stats.dealsCompleted} sold &amp; rented so far</small>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="col-lg-6 dh-about-text" data-aos="fade-left">
              <p className="dh-eyebrow">Our story</p>
              <h2 className="dh-title">A home search without the guesswork</h2>
              <p>
                {SITE.name} is a user-friendly platform that makes buying and renting property
                simple and convenient. Whether you are looking for your dream home or your
                next investment, every detail you need is in one place.
              </p>
              <p>
                Every property is listed by our team with its price, location, size and
                photos, so you know exactly what you are looking at. Create an account,
                send a request in a few clicks and keep track of everything from your
                dashboard.
              </p>
              <div className="d-flex flex-wrap gap-2 mt-4">
                <Link to="/property" className="dh-btn">Browse Properties <FaArrowRight aria-hidden="true" /></Link>
                <Link to="/contact" className="dh-btn dh-btn-glass">Contact Us</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="dh-section pt-0">
        <div className="dh-container">
          <div className="dh-section-head">
            <p className="dh-eyebrow">Why Choose Us</p>
            <h2 className="dh-title">What makes {SITE.name} different</h2>
          </div>
          <div className="row g-4">
            {REASONS.map((reason, index) => (
              <div key={reason.title} className="col-sm-6 col-lg-3" data-aos="fade-up" data-aos-delay={index * 80}>
                <div className="amenity-card dh-hover h-100 text-start">
                  <span className={`dh-icon ${reason.tone} mb-3`} aria-hidden="true">{reason.icon}</span>
                  <h3 className="h5">{reason.title}</h3>
                  <p className="featuredp mb-0">{reason.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="dh-section pt-0">
        <div className="dh-container dh-pillars">
          <div className="amenity-card dh-pillar" data-aos="fade-up">
            <span className="dh-icon" aria-hidden="true"><FaBullseye /></span>
            <h3>Our Mission</h3>
            <p>To make finding and buying a home straightforward, with honest information and no surprises along the way.</p>
          </div>
          <div className="amenity-card dh-pillar" data-aos="fade-up" data-aos-delay="80">
            <span className="dh-icon dh-icon-warm" aria-hidden="true"><FaEye /></span>
            <h3>Our Vision</h3>
            <p>A property market where everyone can compare homes easily and make decisions with confidence.</p>
          </div>
        </div>
      </section>

      <CtaBand title="Ready to find your next home?" text="Browse our latest listings or get in touch with our team." />
    </>
  )
}

export default About
