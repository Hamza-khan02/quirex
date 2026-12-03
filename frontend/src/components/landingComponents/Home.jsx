import React, { useEffect, useState } from 'react'
import NavBar from './NavBar';
import Hero from './Hero';
import TrustBar from './TrustBar';
import Property from './Property';
import BrowseByType from './BrowseByType';
import { ServicesSection } from './Services';
import Counter from './Counter';
import Testimonial from './Testimonial';
import CtaBand from '../common/CtaBand';
import { api } from '../../config/api';

const Home = () => {
  // Live numbers for the hero, the counters and the property-type cards.
  const [stats, setStats] = useState(null);
  useEffect(() => {
    api.get('/api/site-stats').then((response) => {
      if (response?.data?.code == 200) setStats(response.data.data);
    });
  }, []);

  return (
    <>
      <NavBar />
      <Hero stats={stats} />
      <TrustBar />
      <Property featured />
      <BrowseByType stats={stats} />
      <ServicesSection />
      <Counter stats={stats} />
      <Testimonial />
      <CtaBand />
    </>
  )
}

export default Home
