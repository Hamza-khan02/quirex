import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom';
import { FaQuoteLeft } from 'react-icons/fa';
import StarRating from '../common/StarRating';
import { api } from '../../config/api';

// The newest 4- and 5-star reviews written on the site. Hidden until there
// are some.
const Testimonial = () => {
  const [reviews, setReviews] = useState([]);
  useEffect(() => {
    api.get('/api/featured-reviews').then((response) => {
      if (response?.data?.code == 200) setReviews(response.data.data);
    });
  }, []);

  if (reviews.length === 0) return null;

  return (
    <section className="dh-section">
      <div className="dh-container">
        <div className="dh-section-head">
          <p className="dh-eyebrow">Reviews</p>
          <h2 className="dh-title">What Our Customers Say</h2>
        </div>
        <div className="row g-4 justify-content-center">
          {reviews.map((review) => (
            <div key={review._id} className="col-md-6 col-lg-4" data-aos="fade-up">
              <figure className="amenity-card review-card dh-quote-card m-0">
                <span className="dh-quote-mark" aria-hidden="true"><FaQuoteLeft /></span>
                <blockquote>{review.comment}</blockquote>
                <figcaption className="d-flex align-items-center gap-3">
                  <span className="avatar-initial" aria-hidden="true">{review.name.charAt(0).toUpperCase()}</span>
                  <div>
                    <b className="mycolor2">{review.name}</b>
                    <div><StarRating value={review.rating} /></div>
                    <Link to={`/property/${review.propertyId}`} className="small text-decoration-none">{review.propertyTitle}</Link>
                  </div>
                </figcaption>
              </figure>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export default Testimonial
