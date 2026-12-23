import React from 'react';
import Swal from 'sweetalert2';
import { IoAdd, IoCheckmark } from 'react-icons/io5';
import { MAX_COMPARE, toggleCompare, useCompareIds } from '../../config/compare';

// Adds a property to the compare list or takes it off. `variant` is "card"
// (a small pill on the card's photo) or "detail" (a full button).
const CompareButton = ({ property, variant = 'card', className = '' }) => {
  const ids = useCompareIds();
  const selected = ids.includes(property._id);

  const click = () => {
    if (!toggleCompare(property._id)) {
      Swal.fire({
        title: 'Compare',
        text: `You can compare up to ${MAX_COMPARE} properties. Remove one from the list first.`,
        icon: 'info',
      });
    }
  };

  if (variant === 'detail') {
    return (
      <button type="button" onClick={click} aria-pressed={selected} className={`btn dh-btn-outline ${className}`}>
        {selected ? <IoCheckmark aria-hidden="true" /> : <IoAdd aria-hidden="true" />} {selected ? 'Added to Compare' : 'Add to Compare'}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={click}
      aria-pressed={selected}
      title={selected ? 'Remove from compare' : 'Add to compare'}
      className={`dh-compare-pill ${selected ? 'is-on' : ''} ${className}`}
    >
      {selected ? <IoCheckmark aria-hidden="true" /> : <IoAdd aria-hidden="true" />} Compare
    </button>
  );
};

export default CompareButton;
