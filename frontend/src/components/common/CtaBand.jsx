import React from 'react';
import { Link } from 'react-router-dom';
import { FaArrowRight } from 'react-icons/fa6';

// Closing call to action used at the bottom of the home, about and services
// pages.
const CtaBand = ({
  title = 'Ready to find your dream home?',
  text = 'Browse our latest listings, save your favourites and send a request when you find the one.',
}) => (
  <section className="dh-section-tight">
    <div className="dh-container">
      <div className="dh-cta" data-aos="fade-up">
        <h2>{title}</h2>
        <p>{text}</p>
        <div className="dh-cta-actions">
          <Link to="/property" className="dh-btn">Explore Properties <FaArrowRight aria-hidden="true" /></Link>
          <Link to="/contact" className="dh-btn dh-btn-glass">Contact Us</Link>
        </div>
      </div>
    </div>
  </section>
);

export default CtaBand;
