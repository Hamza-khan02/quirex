import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Swal from 'sweetalert2';
import StarRating, { StarInput } from '../common/StarRating';
import { api } from '../../config/api';
import { getUser } from '../../config/auth';

// Reviews of one property. Users can write, update and delete their own
// review; admins can delete any review. `onChange` runs after any change so
// the page can refresh the property's average rating.
const PropertyReviews = ({ propertyId, onChange }) => {
  const user = getUser();
  const [reviews, setReviews] = useState([]);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const response = await api.get(`/api/property/${propertyId}/reviews`);
    if (response?.data?.code == 200) setReviews(response.data.data);
  }, [propertyId]);

  useEffect(() => {
    load();
  }, [load]);

  const mine = reviews.find((review) => user && review.userId === user._id);

  // Start the form from the user's existing review, if there is one.
  useEffect(() => {
    setRating(mine?.rating ?? 0);
    setComment(mine?.comment ?? '');
  }, [mine?._id, mine?.rating, mine?.comment]);

  const submit = async (event) => {
    event.preventDefault();
    if (rating < 1) {
      Swal.fire({ title: 'Review', text: 'Please choose a rating from 1 to 5 stars.', icon: 'error' });
      return;
    }
    setSaving(true);
    const response = await api.post(`/api/property/${propertyId}/reviews`, { rating, comment });
    setSaving(false);
    Swal.fire({ title: 'Review', text: response?.data?.message, icon: response?.data?.code == 200 ? 'success' : 'error' });
    await load();
    onChange?.();
  };

  const remove = async (review) => {
    const confirm = await Swal.fire({
      title: 'Delete review?',
      text: "You won't be able to revert this!",
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Yes, delete it!',
    });
    if (!confirm.isConfirmed) return;
    const response = await api.post('/api/delete-review', { _id: review._id });
    Swal.fire({ title: 'Review', text: response?.data?.message, icon: response?.data?.code == 200 ? 'success' : 'error' });
    await load();
    onChange?.();
  };

  const canDelete = (review) => user && (review.userId === user._id || user.userType === 'admin');
  const showForm = user?.userType === 'user';

  return (
    <section className="dh-reviews">
      <p className="dh-eyebrow">Reviews</p>
      <h2 className="dh-title h3 mb-4">What buyers say</h2>
      <div className="row g-4">
        {/* Buyers write reviews; visitors are asked to log in. Admins,
            owners and agents only read them. */}
        {(!user || user.userType === 'user') && (
          <div className="col-lg-5">
            {showForm ? (
              <form onSubmit={submit} className="form-box">
                <h3 className="h6 fw-bold">{mine ? 'Update your review' : 'Write a review'}</h3>
                <StarInput value={rating} onChange={setRating} />
                <textarea
                  className="form-control mt-2"
                  rows="3"
                  maxLength={1000}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Share your thoughts (optional)"
                  aria-label="Review comment"
                />
                <button type="submit" disabled={saving} className="btn btn1 px-4 mt-3">
                  {mine ? 'Update Review' : 'Submit Review'}
                </button>
              </form>
            ) : (
              <div className="form-box">
                <p className="mb-3">Log in to rate this property.</p>
                <Link to="/login" className="btn btn1 px-4">Login</Link>
              </div>
            )}
          </div>
        )}

        <div className={user && user.userType !== 'user' ? 'col-12' : 'col-lg-7'}>
          {reviews.length == 0 && <div className="amenity-card text-start"><p className="featuredp mb-0">No reviews yet.</p></div>}
          {reviews.map((review) => (
            <div key={review._id} className="amenity-card text-start mb-3 review-card">
              <div className="d-flex justify-content-between align-items-start gap-3">
                <div>
                  <b>{review.name}</b>
                  {review.userId === user?._id && <span className="badge bg-secondary ms-2">You</span>}
                  <div><StarRating value={review.rating} /></div>
                </div>
                <div className="text-end">
                  <small className="featuredp">{new Date(review.createdAt).toLocaleDateString()}</small>
                  {canDelete(review) && (
                    <div>
                      <button type="button" onClick={() => remove(review)} className="btn btn-sm btn-outline-danger mt-1">Delete</button>
                    </div>
                  )}
                </div>
              </div>
              {review.comment && <p className="featuredp mb-0 mt-2 message-cell">{review.comment}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default PropertyReviews;
