import React, { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { IoArrowDown, IoArrowUp, IoCheckmark, IoSparklesOutline } from 'react-icons/io5';
import { api } from '../../config/api';
import { formatPrice } from '../../config/property';
import { useRupeeRate, formatRupees } from '../../config/currency';
import { SITE } from '../../config/site';

const VERDICTS = {
  below: { label: 'Below the usual price', icon: <IoArrowDown />, tone: 'is-below' },
  within: { label: 'Fair price', icon: <IoCheckmark />, tone: 'is-within' },
  above: { label: 'Above the usual price', icon: <IoArrowUp />, tone: 'is-above' },
};

const CONFIDENCE = {
  high: 'High confidence',
  medium: 'Medium confidence',
  low: 'Rough estimate: few similar properties',
};

const STATUS = { sold: 'Sold', rented: 'Rented' };

const perSqFt = (value) => `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}/sq ft`;

const differenceText = (difference) =>
  difference === 0
    ? 'Right at the middle of the estimate.'
    : `${Math.abs(difference)}% ${difference < 0 ? 'below' : 'above'} the middle of the estimate.`;

// The usual range as a band on a track, and the asking price as a dot on it.
const RangeMeter = ({ low, high, price, listingType }) => {
  const money = (value) => formatPrice(value, listingType);
  const lowest = Math.min(low, price ?? low);
  const highest = Math.max(high, price ?? high);
  const pad = (highest - lowest) * 0.15 || highest * 0.1;
  const from = Math.max(0, lowest - pad);
  const at = (value) => ((value - from) / (highest + pad - from)) * 100;
  const label = `Usual range ${money(low)} to ${money(high)}${price ? `; asking price ${money(price)}` : ''}`;
  return (
    <div className="dh-estimate-meter">
      <div className="dh-estimate-track" role="img" aria-label={label}>
        <span
          className="dh-estimate-band"
          style={{ left: `${at(low)}%`, width: `${at(high) - at(low)}%` }}
          title={`Usual range: ${money(low)} – ${money(high)}`}
        />
        {price && (
          <span className="dh-estimate-marker" style={{ left: `${at(price)}%` }} title={`Asking price: ${money(price)}`} />
        )}
      </div>
    </div>
  );
};

// What a property should cost, worked out from similar properties on the
// site, whether its price is below, within or above the usual range, and
// (when the server has Claude) an explanation in plain words.
const PriceEstimate = ({ property }) => {
  const id = useId();
  const rate = useRupeeRate();
  // null while loading; false when it could not be loaded.
  const [estimate, setEstimate] = useState(null);
  const [ai, setAi] = useState({ text: '', error: '', busy: false });

  useEffect(() => {
    api.get(`/api/property/${property._id}/price-estimate`).then((response) => {
      setEstimate(response?.data?.code == 200 ? response.data.data : false);
    });
  }, [property._id]);

  if (estimate === false) return null;

  const explain = async () => {
    setAi({ text: '', error: '', busy: true });
    const response = await api.post(`/api/property/${property._id}/price-estimate/explain`);
    if (response?.data?.code == 200) setAi({ text: response.data.data.text, error: '', busy: false });
    else setAi({ text: '', error: response?.data?.message || 'The AI could not explain this estimate right now.', busy: false });
  };

  const rent = property.listingType === 'rent';
  const money = (value) => formatPrice(value, property.listingType);
  const verdict = estimate?.verdict ? VERDICTS[estimate.verdict] : null;
  const rupees =
    estimate?.available && rate
      ? `≈ ${formatRupees(estimate.low * rate.rate)} – ${formatRupees(estimate.high * rate.rate)}${rent ? '/month' : ''}`
      : '';

  return (
    <section className="amenity-card dh-tool dh-estimate" aria-labelledby={`${id}-title`}>
      <div className="dh-tool-head">
        <span className="dh-icon dh-icon-sm" aria-hidden="true"><IoSparklesOutline /></span>
        <div>
          <h2 id={`${id}-title`}>AI Price Estimate</h2>
          <p>What similar properties on {SITE.name} cost.</p>
        </div>
      </div>

      {estimate === null && <p className="dh-tool-note mt-0">Working out the estimate…</p>}

      {estimate && !estimate.available && <p className="dh-estimate-empty">{estimate.message}</p>}

      {estimate?.available && (
        <>
          <div className="dh-emi-result">
            <small>Estimated {rent ? 'rent' : 'price'}</small>
            <strong data-testid="estimate-range">{money(estimate.low).replace('/month', '')} – {money(estimate.high)}</strong>
            {rupees && <span className="dh-inr">{rupees}</span>}
            <span>
              Middle {money(estimate.mid)}
              {estimate.perSqFt && ` · ${perSqFt(estimate.perSqFt.mid)}`}
            </span>
          </div>

          {verdict && (
            <p className={`dh-estimate-verdict ${verdict.tone}`}>
              <span className="dh-verdict-icon" aria-hidden="true">{verdict.icon}</span>
              <span><b>{verdict.label}.</b> {differenceText(estimate.difference)}</span>
            </p>
          )}

          <RangeMeter low={estimate.low} high={estimate.high} price={estimate.price} listingType={property.listingType} />
          <ul className="dh-estimate-legend">
            <li><i className="dh-estimate-swatch" aria-hidden="true" />Usual range</li>
            {estimate.price && (
              <li>
                <i className="dh-estimate-dot" aria-hidden="true" />
                Asking {money(estimate.price)}
                {estimate.perSqFt?.asking && ` (${perSqFt(estimate.perSqFt.asking)})`}
              </li>
            )}
          </ul>

          <p className="dh-estimate-basis">
            Based on {estimate.basis}. <span className="dh-estimate-confidence">{CONFIDENCE[estimate.confidence]}</span>
          </p>

          {estimate.similar.length > 0 && (
            <details className="dh-estimate-similar">
              <summary>
                {estimate.similar.length < estimate.count
                  ? `See ${estimate.similar.length} of the ${estimate.count} similar properties`
                  : `See the ${estimate.count} similar properties`}
              </summary>
              <ul>
                {estimate.similar.map((item) => (
                  <li key={item._id}>
                    <Link to={`/property/${item._id}`}>{item.title}</Link>
                    <span>
                      {[money(item.price), item.area && `${item.area.toLocaleString('en-US')} sq ft`, item.perSqFt && perSqFt(item.perSqFt), STATUS[item.status]]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {estimate.explainable && (
            <div aria-live="polite">
              {ai.text ? (
                <div className="dh-estimate-ai">
                  <p>{ai.text}</p>
                  <small>Written by AI from the numbers above. It can make mistakes.</small>
                </div>
              ) : (
                <button type="button" className="btn dh-btn-outline w-100 mt-3" onClick={explain} disabled={ai.busy}>
                  <IoSparklesOutline aria-hidden="true" /> {ai.busy ? 'Explaining…' : 'Explain with AI'}
                </button>
              )}
              {ai.error && <p className="text-danger small mt-2 mb-0">{ai.error}</p>}
            </div>
          )}

          <p className="dh-tool-note">An estimate from similar listings on {SITE.name}, not a professional valuation.</p>
        </>
      )}
    </section>
  );
};

export default PriceEstimate;
