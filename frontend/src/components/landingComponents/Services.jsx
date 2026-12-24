import React from 'react';
import { Link } from 'react-router-dom';
import { FaHouseChimney, FaKey, FaHandshake, FaArrowRight } from 'react-icons/fa6';
import NavBar from './NavBar';
import PageHeader from '../common/PageHeader';
import CtaBand from '../common/CtaBand';
import { SITE } from '../../config/site';

const SERVICES = [
  {
    icon: <FaHouseChimney />,
    tone: '',
    title: 'Buy a home',
    text: 'Browse houses, flats, shops and land for sale with clear prices, photos and full details. Found the one? Send a request to buy it in a few clicks.',
    link: { to: '/property?listingType=sale', label: 'Find a home' },
  },
  {
    icon: <FaKey />,
    tone: 'dh-icon-warm',
    title: 'Rent a home',
    text: 'Looking for a place to rent? Filter rentals by location, monthly budget and bedrooms, save favourites to your wishlist and request the one you like.',
    link: { to: '/property?listingType=rent', label: 'Find a rental' },
  },
  {
    icon: <FaHandshake />,
    tone: '',
    title: 'Sell a home',
    text: `Want to sell or let your property? Sign up as an owner or agent and tell us about it. Our team verifies you and lists it on ${SITE.name} under your name, so buyers can call or message you directly.`,
    link: { to: '/register', label: 'Sign up as an owner' },
  },
];

const STEPS = [
  { title: 'Search', text: 'Filter by location, type, budget and bedrooms to find homes that fit.' },
  { title: 'Save', text: 'Tap the heart to keep favourites in your wishlist and compare them later.' },
  { title: 'Request', text: 'Send a buy or rent request. Our team reviews it and you follow it under Requests.' },
  { title: 'Move in', text: 'Once approved, the property appears under My Properties. Welcome home.' },
];

// The three service cards, shared by the home page and the Services page.
export const ServiceCards = () => (
  <div className="row g-4">
    {SERVICES.map((service, index) => (
      <div key={service.title} className="col-md-4" data-aos="fade-up" data-aos-delay={index * 80}>
        <div className="amenity-card dh-service-card dh-hover">
          <span className="dh-service-num" aria-hidden="true">0{index + 1}</span>
          <span className={`dh-icon ${service.tone}`} aria-hidden="true">{service.icon}</span>
          <h3>{service.title}</h3>
          <p>{service.text}</p>
          <Link to={service.link.to} className="dh-text-link">
            {service.link.label} <FaArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    ))}
  </div>
);

// Home page section.
export const ServicesSection = () => (
  <section className="dh-section">
    <div className="dh-container">
      <div className="dh-section-head">
        <p className="dh-eyebrow">Our Services</p>
        <h2 className="dh-title">Everything in one place</h2>
        <p className="dh-lead">Whether you are buying, renting or selling, we keep every step simple and clear.</p>
      </div>
      <ServiceCards />
    </div>
  </section>
);

// The Services page.
const Services = () => (
  <>
    <NavBar />
    <PageHeader
      eyebrow="Our Services"
      title="Buy, rent or sell with confidence"
      subtitle="Clear prices, real photos and a simple request process, from the first search to the day you get the keys."
      align="center"
    />

    <section className="dh-section">
      <div className="dh-container">
        <ServiceCards />
      </div>
    </section>

    <section className="dh-section pt-0">
      <div className="dh-container">
        <div className="dh-section-head">
          <p className="dh-eyebrow">How it works</p>
          <h2 className="dh-title">From search to keys in four steps</h2>
        </div>
        <ol className="dh-steps">
          {STEPS.map((step, index) => (
            <li key={step.title} className="dh-step" data-aos="fade-up" data-aos-delay={index * 80}>
              <span className="dh-step-num" aria-hidden="true">{index + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>

    <CtaBand />
  </>
);

export default Services;
