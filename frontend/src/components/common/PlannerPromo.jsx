import React from 'react';
import { Link } from 'react-router-dom';
import { IoSparklesOutline } from 'react-icons/io5';
import { useAiEnabled } from '../../config/planner';

// On a land or flat listing: a link to the AI Home Planner, with the
// listing's size filled in. Hidden when the server's AI is off.
const PlannerPromo = ({ property }) => {
  const enabled = useAiEnabled();
  const land = property.propertyType === 'land';
  if (!enabled || !['land', 'flat'].includes(property.propertyType)) return null;
  return (
    <section className="amenity-card dh-tool dh-planner-promo" aria-labelledby="planner-promo-title">
      <div className="dh-tool-head">
        <span className="dh-icon dh-icon-sm dh-icon-warm" aria-hidden="true"><IoSparklesOutline /></span>
        <div>
          <h2 id="planner-promo-title">{land ? 'Design a home for this plot' : 'Plan the interiors of this flat'}</h2>
          <p>AI Home Planner</p>
        </div>
      </div>
      <p className="dh-planner-promo-text">
        See a furnished floor plan with room sizes, a 3D view, interior ideas, Vastu tips and a rough cost{land ? ' to build' : ''}, in a minute or two.
      </p>
      <Link to={`/home-planner?from=${property._id}`} className="dh-btn dh-btn-accent">
        <IoSparklesOutline aria-hidden="true" /> {land ? 'Design a home here' : 'Plan this flat'}
      </Link>
    </section>
  );
};

export default PlannerPromo;
