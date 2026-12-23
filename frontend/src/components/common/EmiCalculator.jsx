import React, { useId, useState } from 'react';
import { IoCalculatorOutline } from 'react-icons/io5';
import { calculateEmi } from '../../config/emi';
import { formatPrice } from '../../config/property';
import RupeePrice from './RupeePrice';

const money = (value) => formatPrice(Math.round(value));
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

// Estimates the monthly home-loan payment (EMI) for a sale listing. Nothing
// is sent anywhere: it is worked out in the browser as the sliders move.
const EmiCalculator = ({ price }) => {
  const id = useId();
  const [downPaymentPercent, setDownPaymentPercent] = useState(20);
  // Kept as typed so the field can be cleared while editing.
  const [rateText, setRateText] = useState('8.5');
  const [years, setYears] = useState(20);

  const yearlyRate = clamp(Number(rateText) || 0, 0, 30);
  const result = calculateEmi({ price, downPaymentPercent, yearlyRate, years });
  const principalShare = result.totalPayment > 0 ? (result.principal / result.totalPayment) * 100 : 100;

  return (
    <section className="amenity-card dh-tool" aria-labelledby={`${id}-title`}>
      <div className="dh-tool-head">
        <span className="dh-icon dh-icon-sm" aria-hidden="true"><IoCalculatorOutline /></span>
        <div>
          <h2 id={`${id}-title`}>EMI Calculator</h2>
          <p>Estimate your monthly loan payment.</p>
        </div>
      </div>

      <div className="dh-emi-field">
        <div className="dh-emi-label">
          <label htmlFor={`${id}-down`}>Down payment</label>
          <span>{downPaymentPercent}% · {money(result.downPayment)}</span>
        </div>
        <input
          id={`${id}-down`}
          type="range"
          className="form-range"
          min="0"
          max="90"
          step="5"
          value={downPaymentPercent}
          onChange={(event) => setDownPaymentPercent(Number(event.target.value))}
        />
      </div>

      <div className="dh-emi-field">
        <div className="dh-emi-label">
          <label htmlFor={`${id}-rate`}>Interest rate (% per year)</label>
        </div>
        <input
          id={`${id}-rate`}
          type="number"
          className="form-control"
          min="0"
          max="30"
          step="0.1"
          inputMode="decimal"
          value={rateText}
          onChange={(event) => setRateText(event.target.value)}
        />
      </div>

      <div className="dh-emi-field">
        <div className="dh-emi-label">
          <label htmlFor={`${id}-years`}>Loan tenure</label>
          <span>{years} {years === 1 ? 'year' : 'years'}</span>
        </div>
        <input
          id={`${id}-years`}
          type="range"
          className="form-range"
          min="1"
          max="30"
          step="1"
          value={years}
          onChange={(event) => setYears(Number(event.target.value))}
        />
      </div>

      <div className="dh-emi-result" aria-live="polite">
        <small>Monthly EMI</small>
        <strong data-testid="emi-amount">{money(result.emi)}</strong>
        {/* Banks quote the EMI to the rupee. */}
        <RupeePrice price={result.emi} exact />
        <span>for {result.months} months</span>
      </div>

      <div className="dh-emi-split" role="img" aria-label={`Principal ${Math.round(principalShare)}%, interest ${100 - Math.round(principalShare)}% of the total paid`}>
        <span className="dh-emi-principal" style={{ width: `${principalShare}%` }} />
      </div>
      <dl className="dh-emi-breakdown">
        <div><dt><i className="dh-emi-dot dh-emi-dot-principal" aria-hidden="true" />Loan amount</dt><dd>{money(result.principal)}<RupeePrice price={result.principal} /></dd></div>
        <div><dt><i className="dh-emi-dot dh-emi-dot-interest" aria-hidden="true" />Total interest</dt><dd>{money(result.totalInterest)}<RupeePrice price={result.totalInterest} /></dd></div>
        <div className="dh-emi-total"><dt>Total paid to the bank</dt><dd>{money(result.totalPayment)}<RupeePrice price={result.totalPayment} /></dd></div>
      </dl>
      <p className="dh-tool-note">An estimate only. Your bank's rate and fees decide the real amount.</p>
    </section>
  );
};

export default EmiCalculator;
