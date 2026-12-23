import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IoLocationOutline } from 'react-icons/io5';
import { api, getImageUrl } from '../../config/api';
import { STATUS_LABELS, formatPrice, formatPlace } from '../../config/property';
import RupeePrice from './RupeePrice';
import { clearRecent, forgetRecent, getRecentIds } from '../../config/recent';

// A row of the properties this person opened recently, newest first.
// `excludeId` leaves out the property being viewed. Renders nothing when
// there is no history. Give it a `key` per page so it reads the list afresh.
const RecentlyViewed = ({ excludeId, limit = 6 }) => {
  const [ids] = useState(() => getRecentIds().filter((id) => id !== excludeId).slice(0, limit));
  const [items, setItems] = useState([]);
  const key = ids.join(',');

  useEffect(() => {
    if (!key) return;
    api.get(`/api/property-batch?ids=${key}`).then((response) => {
      if (response?.data?.code != 200) return;
      const list = response.data.data;
      setItems(list);
      const missing = key.split(',').filter((id) => !list.some((p) => p._id === id));
      if (missing.length) forgetRecent(missing);
    });
  }, [key]);

  if (items.length === 0) return null;

  const clear = () => {
    clearRecent();
    setItems([]);
  };

  return (
    <section className="dh-recent" aria-labelledby="recent-title">
      <div className="dh-recent-head">
        <div>
          <p className="dh-eyebrow">Recently viewed</p>
          <h2 id="recent-title" className="dh-title h4 mb-0">Pick up where you left off</h2>
        </div>
        <button type="button" onClick={clear} className="btn btn-sm btn-outline-secondary">Clear History</button>
      </div>
      <ul className="dh-recent-list">
        {items.map((p) => (
          <li key={p._id}>
            <Link to={`/property/${p._id}`} className="dh-recent-item">
              <img src={getImageUrl(p.pic)} alt="" loading="lazy" />
              <span className="dh-recent-text">
                <strong>{p.title}</strong>
                <span className="dh-recent-location"><IoLocationOutline aria-hidden="true" />{formatPlace(p)}</span>
                <span className="dh-recent-price">
                  {formatPrice(p.price, p.listingType)}
                  <RupeePrice price={p.price} listingType={p.listingType} className="dh-inr dh-inr-inline" />
                  {p.status !== 'available' && <span className="badge bg-dark ms-2">{STATUS_LABELS[p.status]}</span>}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default RecentlyViewed;
