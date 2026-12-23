import React from 'react';
import { useRupeeRate, rupeePrice, rateNote } from '../../config/currency';

// A dollar price in rupees, "≈ ₹2.31 Cr", shown next to the dollar price.
// `note` adds the rate used on a line of its own. Renders nothing until the
// rate has loaded.
const RupeePrice = ({ price, listingType, exact = false, note = false, className = 'dh-inr' }) => {
  const rate = useRupeeRate();
  const text = rupeePrice(price, listingType, rate, { exact });
  if (!text) return null;
  if (!note) return <span className={className} title={`At ${rateNote(rate)}`}>{text}</span>;
  return (
    <>
      <span className={className}>{text}</span>
      <span className="dh-inr-note">at {rateNote(rate)}</span>
    </>
  );
};

export default RupeePrice;
