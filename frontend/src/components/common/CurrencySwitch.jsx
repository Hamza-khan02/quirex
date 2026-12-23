import React from 'react';

// Two small buttons to type prices in US dollars or Indian rupees. `value`
// is 'USD' or 'INR'; ids start with `idPrefix`.
const CurrencySwitch = ({ idPrefix, value, onChange, rupeesDisabled = false, label = 'Type the price in' }) => (
  <div className="btn-group btn-group-sm dh-currency-switch" role="group" aria-label={label}>
    <input
      type="radio"
      className="btn-check"
      name={`${idPrefix}-currency`}
      id={`${idPrefix}-currency-usd`}
      checked={value === 'USD'}
      onChange={() => onChange('USD')}
    />
    <label className="btn" htmlFor={`${idPrefix}-currency-usd`}>$ USD</label>
    <input
      type="radio"
      className="btn-check"
      name={`${idPrefix}-currency`}
      id={`${idPrefix}-currency-inr`}
      checked={value === 'INR'}
      disabled={rupeesDisabled}
      onChange={() => onChange('INR')}
    />
    <label className="btn" htmlFor={`${idPrefix}-currency-inr`} title={rupeesDisabled ? 'Waiting for the exchange rate' : undefined}>₹ INR</label>
  </div>
);

export default CurrencySwitch;
