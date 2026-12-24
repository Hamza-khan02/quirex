import React, { useEffect, useState } from 'react';
import { IoSparklesOutline } from 'react-icons/io5';
import { api } from '../../config/api';
import { formatPrice } from '../../config/property';
import { useRupeeRate, formatRupees } from '../../config/currency';

// How long the form has to stay unchanged before the suggestion is asked for.
const WAIT_MS = 400;

const HINTS = {
  'no-place': 'Choose the state and city to see a suggested price from similar properties.',
  'no-size': 'Enter the area in square feet (for a house or flat, the bedrooms will do) to see a suggested price.',
};

// A size the form would accept, or '' while it is empty or wrong (a negative
// area, half a bedroom), so the server is only asked about real values.
const filled = (value) => value != null && String(value).trim() !== '';
const positive = (value) => (filled(value) && Number(value) > 0 ? String(value).trim() : '');
const whole = (value) => (filled(value) && Number.isInteger(Number(value)) && Number(value) >= 0 ? String(value).trim() : '');

// The property form's suggested price: the usual range of similar properties
// on the site (the AI Price Estimate of the property page), with a button
// that puts its middle in the price box. `fields` are the form's current
// listingType, propertyType, state, city, area and bedrooms; excludeId is
// the property being edited.
const PriceSuggestion = ({ fields, price, excludeId, onUse }) => {
  const rate = useRupeeRate();
  const [estimate, setEstimate] = useState(null);
  const { listingType, propertyType, state, city } = fields;
  const area = positive(fields.area);
  const bedrooms = whole(fields.bedrooms);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      const response = await api.post('/api/admin-price-estimate', {
        listingType,
        propertyType,
        state,
        city,
        area,
        bedrooms,
        excludeId,
      });
      if (live) setEstimate(response?.data?.code == 200 ? response.data.data : null);
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [listingType, propertyType, state, city, area, bedrooms, excludeId]);

  if (!estimate) return null;
  if (!estimate.available) {
    return (
      <div className="dh-price-suggestion" data-testid="price-suggestion">
        <p><IoSparklesOutline aria-hidden="true" /> {HINTS[estimate.reason] ?? estimate.message}</p>
      </div>
    );
  }

  const rent = listingType === 'rent';
  const money = (value) => formatPrice(value, listingType);
  const typed = Number(price);
  let comparison = '';
  if (typed > 0) {
    const difference = Math.round(((typed - estimate.mid) / estimate.mid) * 100);
    const where = typed < estimate.low ? 'below the usual range' : typed > estimate.high ? 'above the usual range' : 'within the usual range';
    comparison = `Your price is ${where}${difference === 0 ? '.' : `, ${Math.abs(difference)}% ${difference < 0 ? 'under' : 'over'} the middle.`}`;
  }

  return (
    <div className="dh-price-suggestion" data-testid="price-suggestion" aria-live="polite">
      <p>
        <IoSparklesOutline aria-hidden="true" /> Suggested {rent ? 'rent' : 'price'}:{' '}
        <strong>{money(estimate.low).replace('/month', '')} – {money(estimate.high)}</strong>
        {rate && ` (≈ ${formatRupees(estimate.low * rate.rate)} – ${formatRupees(estimate.high * rate.rate)})`}
        <br />
        Based on {estimate.basis}.{comparison && ` ${comparison}`}
      </p>
      <button type="button" className="btn btn-sm dh-btn-outline" onClick={() => onUse(estimate.mid)}>
        Use {money(estimate.mid)}
      </button>
    </div>
  );
};

export default PriceSuggestion;
