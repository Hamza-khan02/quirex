import React, { useEffect, useRef, useState } from 'react';
import { AmenityIcon } from './Amenities';
import LocationFields from './LocationFields';
import CurrencySwitch from './CurrencySwitch';
import { PROPERTY_TYPES, LISTING_TYPES, AMENITIES } from '../../config/property';
import { useRupeeRate, typedCurrency, rememberTypedCurrency, readRupees, groupRupees, rupeesToDollars } from '../../config/currency';

// `amenities` is kept as a comma-separated list: "parking,lift". The price
// range is in dollars (minPrice, maxPrice) or in rupees (minPriceInr,
// maxPriceInr), which the backend converts.
const FIELDS = ['q', 'listingType', 'propertyType', 'state', 'city', 'pincode', 'location', 'amenities', 'minPrice', 'maxPrice', 'minPriceInr', 'maxPriceInr', 'bedrooms', 'sort', 'available'];

// [in dollars, in rupees] for each end of the price range.
const PRICE_ENDS = [
  { end: 'min', word: 'Min', usd: 'minPrice', inr: 'minPriceInr' },
  { end: 'max', word: 'Max', usd: 'maxPrice', inr: 'maxPriceInr' },
];
const RUPEE_FIELDS = PRICE_ENDS.map((price) => price.inr);
const DOLLAR_FIELDS = PRICE_ENDS.map((price) => price.usd);

// The currency of the prices in a URL query, or null if it has none.
const urlCurrency = (searchParams) => {
  if (RUPEE_FIELDS.some((name) => searchParams.get(name))) return 'INR';
  if (DOLLAR_FIELDS.some((name) => searchParams.get(name))) return 'USD';
  return null;
};

// Rupees in a URL ("5000000") are shown in Indian digit groups.
const shownRupees = (value) => (Number.isFinite(readRupees(value)) ? groupRupees(readRupees(value)) : value);

// Settings of the page rather than filters (List or Map view): searching and
// resetting keep them.
const KEPT = ['view'];

// A new query with the kept settings of `searchParams`.
const keptParams = (searchParams) => {
  const next = new URLSearchParams();
  for (const name of KEPT) if (searchParams.get(name)) next.set(name, searchParams.get(name));
  return next;
};

const readValues = (searchParams) =>
  Object.fromEntries(
    FIELDS.map((field) => {
      const value = searchParams.get(field) ?? '';
      return [field, RUPEE_FIELDS.includes(field) && value ? shownRupees(value) : value];
    })
  );

// The filters in a URL query, ignoring `page`, as a comparable string.
const filtersKey = (searchParams) => JSON.stringify(readValues(searchParams));

// Search form for property lists. Applying it writes the filters into the URL
// query; usePropertySearch then loads the matching page.
const PropertyFilters = ({ searchParams, setSearchParams }) => {
  const [values, setValues] = useState(() => readValues(searchParams));
  // The currency of the price range: the URL's, else the one this browser
  // last typed prices in.
  const [currency, setCurrency] = useState(() => urlCurrency(searchParams) ?? typedCurrency());
  const rate = useRupeeRate();
  // The filters the form last showed. Search and Reset update the form
  // themselves, so only URL changes from elsewhere (back button, links)
  // refill it; otherwise a late refill could wipe what the user just typed.
  const shownKey = useRef(filtersKey(searchParams));

  useEffect(() => {
    const key = filtersKey(searchParams);
    if (key === shownKey.current) return;
    shownKey.current = key;
    setValues(readValues(searchParams));
    setCurrency((current) => urlCurrency(searchParams) ?? current);
  }, [searchParams]);

  const update = (event) => {
    const { name, value, type, checked } = event.target;
    setValues((previous) => ({ ...previous, [name]: type === 'checkbox' ? (checked ? 'true' : '') : value }));
  };

  const changePlace = (patch) => setValues((previous) => ({ ...previous, ...patch }));

  // Digits, Indian commas and a decimal point only.
  const updateRupees = (event) => {
    const { name, value } = event.target;
    setValues((previous) => ({ ...previous, [name]: value.replace(/[^\d,.\s]/g, '') }));
  };
  // "5000000" becomes "50,00,000" when the box is left.
  const tidyRupees = (event) => {
    const { name, value } = event.target;
    if (Number.isFinite(readRupees(value))) setValues((previous) => ({ ...previous, [name]: groupRupees(readRupees(value)) }));
  };

  // Switching currency carries what was typed across, at today's rate.
  const chooseCurrency = (next) => {
    if (next === currency) return;
    rememberTypedCurrency(next);
    setCurrency(next);
    setValues((previous) => {
      const moved = { ...previous };
      for (const { usd, inr } of PRICE_ENDS) {
        if (next === 'INR') {
          const dollars = Number(previous[usd]);
          moved[inr] = previous[usd] !== '' && Number.isFinite(dollars) && rate ? groupRupees(dollars * rate.rate) : '';
          moved[usd] = '';
        } else {
          const rupees = readRupees(previous[inr]);
          moved[usd] = Number.isFinite(rupees) && rate ? String(rupeesToDollars(rupees, rate)) : '';
          moved[inr] = '';
        }
      }
      return moved;
    });
  };

  const pickedAmenities = values.amenities ? values.amenities.split(',') : [];
  // Kept in the standard order so the same choice always gives the same URL.
  const toggleAmenity = (name) =>
    setValues((previous) => {
      const picked = previous.amenities ? previous.amenities.split(',') : [];
      const next = picked.includes(name) ? picked.filter((item) => item !== name) : [...picked, name];
      return { ...previous, amenities: AMENITIES.map((a) => a.value).filter((value) => next.includes(value)).join(',') };
    });

  const apply = (event) => {
    event.preventDefault();
    const next = keptParams(searchParams);
    for (const [name, value] of Object.entries(values)) {
      if (value === '') continue;
      // Only the shown currency's price range counts.
      if (DOLLAR_FIELDS.includes(name) && currency !== 'USD') continue;
      if (RUPEE_FIELDS.includes(name)) {
        const rupees = readRupees(value);
        if (currency === 'INR' && Number.isFinite(rupees) && rupees >= 0) next.set(name, String(rupees));
        continue;
      }
      next.set(name, value);
    }
    shownKey.current = filtersKey(next);
    setSearchParams(next);
  };

  const reset = () => {
    const empty = keptParams(searchParams);
    shownKey.current = filtersKey(empty);
    setValues(readValues(empty));
    setSearchParams(empty);
  };

  return (
    <form onSubmit={apply} className="form-box dh-filters mb-4" aria-label="Search properties">
      <div className="row g-3 align-items-end">
        <div className="col-lg-6 col-md-12">
          <label htmlFor="filter-q" className="form-label">Search</label>
          <input id="filter-q" name="q" value={values.q} onChange={update} className="form-control" placeholder="Title, place, pincode or keyword" />
        </div>
        <div className="col-lg-3 col-md-6 col-6">
          <label htmlFor="filter-listingType" className="form-label">Buy or Rent</label>
          <select id="filter-listingType" name="listingType" value={values.listingType} onChange={update} className="form-select">
            <option value="">All</option>
            {LISTING_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>
        </div>
        <div className="col-lg-3 col-md-6 col-6">
          <label htmlFor="filter-propertyType" className="form-label">Type</label>
          <select id="filter-propertyType" name="propertyType" value={values.propertyType} onChange={update} className="form-select">
            <option value="">Any type</option>
            {PROPERTY_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>
        </div>
        <LocationFields idPrefix="filter" values={values} onChange={changePlace} />

        <fieldset className="col-12">
          <legend className="form-label">Amenities{pickedAmenities.length > 0 && <span className="featuredp fw-normal"> · {pickedAmenities.length} selected</span>}</legend>
          <div className="dh-amenity-picker dh-amenity-picker-sm">
            {AMENITIES.map((amenity) => (
              <label key={amenity.value} className="dh-amenity-option" htmlFor={`filter-amenity-${amenity.value}`}>
                <input
                  id={`filter-amenity-${amenity.value}`}
                  type="checkbox"
                  checked={pickedAmenities.includes(amenity.value)}
                  onChange={() => toggleAmenity(amenity.value)}
                />
                <AmenityIcon name={amenity.value} />
                {amenity.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="col-lg-4 col-md-6 col-12 dh-price-range" role="group" aria-labelledby="filter-price-label">
          <div className="dh-label-row">
            <span id="filter-price-label" className="form-label">Price ({currency === 'INR' ? '₹' : '$'})</span>
            <CurrencySwitch idPrefix="filter" value={currency} onChange={chooseCurrency} label="Search prices in" />
          </div>
          <div className="row g-2">
            {PRICE_ENDS.map(({ end, word, usd, inr }) => {
              const name = currency === 'INR' ? inr : usd;
              return (
                <div className="col-6" key={end}>
                  <label htmlFor={`filter-${name}`} className="visually-hidden">
                    {word} price in {currency === 'INR' ? 'rupees' : 'dollars'}
                  </label>
                  <div className="input-group">
                    <span className="input-group-text" aria-hidden="true">{word}</span>
                    {currency === 'INR' ? (
                      <input
                        id={`filter-${name}`}
                        type="text"
                        inputMode="numeric"
                        name={name}
                        value={values[name]}
                        onChange={updateRupees}
                        onBlur={tidyRupees}
                        className="form-control"
                        placeholder="Any"
                      />
                    ) : (
                      <input id={`filter-${name}`} type="number" min="0" name={name} value={values[name]} onChange={update} className="form-control" placeholder="Any" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="col-lg-2 col-md-3 col-6">
          <label htmlFor="filter-bedrooms" className="form-label">Bedrooms</label>
          <select id="filter-bedrooms" name="bedrooms" value={values.bedrooms} onChange={update} className="form-select">
            <option value="">Any</option>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}+</option>)}
          </select>
        </div>
        <div className="col-lg-2 col-md-3 col-6">
          <label htmlFor="filter-sort" className="form-label">Sort By</label>
          <select id="filter-sort" name="sort" value={values.sort} onChange={update} className="form-select">
            <option value="">Newest</option>
            <option value="featured">Featured first</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
        <div className="col-lg-2 col-md-6 col-6">
          <div className="form-check mb-2">
            <input id="filter-available" type="checkbox" name="available" checked={values.available === 'true'} onChange={update} className="form-check-input" />
            <label htmlFor="filter-available" className="form-check-label">Available only</label>
          </div>
        </div>
        <div className="col-lg-2 col-md-6 col-6 d-flex gap-2">
          <button type="submit" className="btn btn1 btn-sm flex-fill">Search</button>
          <button type="button" onClick={reset} className="btn btn-sm btn-outline-secondary flex-fill">Reset</button>
        </div>
      </div>
    </form>
  );
};

export default PropertyFilters;
