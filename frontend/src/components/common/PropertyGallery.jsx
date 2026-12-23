import React, { useState } from 'react';
import { IoChevronBack, IoChevronForward } from 'react-icons/io5';
import { getImageUrl } from '../../config/api';

// The detail page's photos: one large photo with previous/next arrows and a
// row of thumbnails below it. `photos` is the cover photo followed by the
// gallery; `children` (the badges) sit on top of the large photo. Give it a
// `key` per property so it starts at the first photo on every property.
const PropertyGallery = ({ photos, title, children }) => {
  const [selected, setSelected] = useState(0);
  const count = photos.length;
  const index = Math.min(selected, count - 1);
  const go = (step) => setSelected((index + step + count) % count);

  // Left and right arrow keys work while an arrow or thumbnail has focus.
  const onKeyDown = (event) => {
    if (count < 2) return;
    if (event.key === 'ArrowLeft') go(-1);
    if (event.key === 'ArrowRight') go(1);
  };

  return (
    <div className="dh-gallery" onKeyDown={onKeyDown}>
      <div className="dh-detail-media">
        <img
          src={getImageUrl(photos[index])}
          alt={count > 1 ? `${title}, photo ${index + 1} of ${count}` : title}
        />
        {children}
        {count > 1 && (
          <>
            <button type="button" className="dh-gallery-nav dh-gallery-prev" onClick={() => go(-1)} aria-label="Previous photo">
              <IoChevronBack aria-hidden="true" />
            </button>
            <button type="button" className="dh-gallery-nav dh-gallery-next" onClick={() => go(1)} aria-label="Next photo">
              <IoChevronForward aria-hidden="true" />
            </button>
            <span className="dh-gallery-count" aria-live="polite">{index + 1} / {count}</span>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="dh-gallery-thumbs" role="group" aria-label="Photos">
          {photos.map((photo, i) => (
            <button
              key={photo}
              type="button"
              className={`dh-gallery-thumb ${i === index ? 'is-active' : ''}`}
              onClick={() => setSelected(i)}
              aria-label={`Show photo ${i + 1}`}
              aria-current={i === index ? 'true' : undefined}
            >
              <img src={getImageUrl(photo)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default PropertyGallery;
