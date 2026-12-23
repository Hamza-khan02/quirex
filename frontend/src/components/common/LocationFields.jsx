import React, { useEffect, useRef, useState } from 'react';
import {
  getStates,
  getCities,
  getPincodes,
  getLocalities,
  lookupPincode,
  cityLabel,
  propertiesCount,
  PINCODE_PATTERN,
} from '../../config/locations';

// Grid columns of State, City, Pincode and Area in a Bootstrap row.
const COLUMNS = {
  state: 'col-lg-3 col-md-6',
  city: 'col-lg-3 col-md-6',
  pincode: 'col-lg-2 col-md-4',
  location: 'col-lg-4 col-md-8',
};

// The list `load(...args)` gives, kept in state; [] while it loads, so a
// new state never shows the previous state's cities.
const useList = (load, ...args) => {
  const key = JSON.stringify(args);
  const [result, setResult] = useState({ key: null, items: [] });
  useEffect(() => {
    let current = true;
    load(...JSON.parse(key)).then((items) => {
      if (current) setResult({ key, items });
    });
    return () => {
      current = false;
    };
  }, [load, key]);
  return result.key === key ? result.items : [];
};

// "N.I.A., Baner and 2 more"
const areasText = (areas = []) =>
  areas.length > 3 ? `${areas.slice(0, 3).join(', ')} and ${areas.length - 3} more` : areas.join(', ');

// Places with properties first, then the rest, each in the server's order.
const byListings = (items) => [items.filter((item) => item.listings > 0), items.filter((item) => !(item.listings > 0))];

// A select's options; with `grouped`, places with properties come first
// under their own heading. A value not in the list (still loading, or an
// older spelling) gets an option of its own so the select can show it.
const PlaceOptions = ({ items, value, label, grouped, otherHeading }) => {
  const extra = value && !items.some((item) => item.name === value) ? <option value={value}>{value}</option> : null;
  const option = (item) => (
    <option key={item.name} value={item.name}>
      {grouped && item.listings > 0 ? `${label(item)} (${item.listings})` : label(item)}
    </option>
  );
  const [listed, others] = byListings(items);
  if (!grouped || listed.length === 0) return <>{extra}{items.map(option)}</>;
  return (
    <>
      {extra}
      <optgroup label="With properties">{listed.map(option)}</optgroup>
      <optgroup label={otherHeading}>{others.map(option)}</optgroup>
    </>
  );
};

// State, City / District, Pincode and Area inputs for India. Controlled:
// `values` holds { state, city, pincode, location } and `onChange` gets the
// fields that changed. Choosing a state clears the city and pincode; typing
// a pincode fills in its state and city.
//   mode="search"  the search filters: every field may stay "Any", and
//                  places that have properties are listed first, with how
//                  many
//   mode="form"    the property form: a state and city are to be chosen,
//                  the pincode is optional
const LocationFields = ({
  idPrefix,
  values,
  onChange,
  mode = 'search',
  errors = {},
  areaPlaceholder = 'e.g. Baner',
  columns = COLUMNS,
}) => {
  const forForm = mode === 'form';
  const showCounts = !forForm;
  const states = useList(getStates);
  const cities = useList(getCities, values.state);
  const pincodes = useList(getPincodes, values.state, values.city);
  const localities = useList(getLocalities, values.state, values.city);
  // What the typed pincode turned out to be: { text, error }.
  const [pinNote, setPinNote] = useState(null);
  // Counts pincode lookups, so an answer that comes after a newer change is
  // ignored.
  const lookups = useRef(0);

  const changeState = (event) => {
    lookups.current += 1;
    setPinNote(null);
    onChange({ state: event.target.value, city: '', pincode: '' });
  };

  const changeCity = (event) => {
    lookups.current += 1;
    setPinNote(null);
    onChange({ city: event.target.value, pincode: '' });
  };

  const changePincode = async (event) => {
    const pincode = event.target.value.replace(/\D/g, '').slice(0, 6);
    const lookup = ++lookups.current;
    setPinNote(null);
    onChange({ pincode });
    if (!PINCODE_PATTERN.test(pincode)) return;

    const { places, message } = await lookupPincode(pincode);
    if (lookup !== lookups.current) return;
    if (!places.length) {
      setPinNote({ error: true, text: message || `Pincode ${pincode} was not found.` });
      return;
    }
    const place = places.find((p) => p.state === values.state && p.city === values.city) ?? places[0];
    if (place.state !== values.state || place.city !== values.city) onChange({ state: place.state, city: place.city });
    const others = places.filter((p) => p !== place).map((p) => `${p.city}, ${p.state}`);
    setPinNote({
      error: false,
      text: `Pincode ${pincode}: ${areasText(place.areas)} in ${place.city}, ${place.state}.${others.length ? ` It also serves ${others.join('; ')}.` : ''}`,
    });
  };

  const [listedPins, otherPins] = byListings(pincodes);
  const pinOptions = showCounts ? [...listedPins, ...otherPins] : pincodes;
  const ids = {
    state: `${idPrefix}-state`,
    city: `${idPrefix}-city`,
    pincode: `${idPrefix}-pincode`,
    location: `${idPrefix}-location`,
    note: `${idPrefix}-pincode-note`,
  };
  const error = (field) => errors[field] && <p className="text-danger mb-0">{errors[field]}</p>;

  return (
    <>
      <div className={columns.state}>
        <label htmlFor={ids.state} className="form-label">State</label>
        <select
          id={ids.state}
          value={values.state}
          onChange={changeState}
          className="form-select"
          aria-invalid={errors.state ? true : undefined}
        >
          <option value="">{forForm ? 'Choose a state' : 'Any state'}</option>
          <PlaceOptions
            items={states}
            value={values.state}
            label={(state) => state.name}
            grouped={showCounts}
            otherHeading="Other states and union territories"
          />
        </select>
        {error('state')}
      </div>

      <div className={columns.city}>
        <label htmlFor={ids.city} className="form-label">City / District</label>
        <select
          id={ids.city}
          value={values.city}
          onChange={changeCity}
          disabled={!values.state}
          className="form-select"
          aria-invalid={errors.city ? true : undefined}
        >
          <option value="">
            {!values.state ? 'Choose a state first' : forForm ? 'Choose a city or district' : 'Any city'}
          </option>
          <PlaceOptions
            items={cities}
            value={values.city}
            label={cityLabel}
            grouped={showCounts}
            otherHeading="Other cities and districts"
          />
        </select>
        {error('city')}
      </div>

      <div className={columns.pincode}>
        <label htmlFor={ids.pincode} className="form-label">Pincode{forForm && ' (optional)'}</label>
        <input
          id={ids.pincode}
          value={values.pincode}
          onChange={changePincode}
          className="form-control"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          placeholder="6 digits"
          list={`${ids.pincode}-list`}
          aria-describedby={pinNote ? ids.note : undefined}
          aria-invalid={errors.pincode || pinNote?.error ? true : undefined}
        />
        <datalist id={`${ids.pincode}-list`}>
          {pinOptions.map((p) => (
            <option key={p.pincode} value={p.pincode}>
              {`${areasText(p.areas)}${showCounts && p.listings > 0 ? ` · ${propertiesCount(p.listings)}` : ''}`}
            </option>
          ))}
        </datalist>
        <span className="visually-hidden" aria-live="polite">{pinNote?.text ?? ''}</span>
        {error('pincode')}
      </div>

      <div className={columns.location}>
        <label htmlFor={ids.location} className="form-label">Area / locality</label>
        <input
          id={ids.location}
          value={values.location}
          onChange={(event) => onChange({ location: event.target.value })}
          className="form-control"
          autoComplete="off"
          placeholder={areaPlaceholder}
          list={`${ids.location}-list`}
          aria-invalid={errors.location ? true : undefined}
        />
        <datalist id={`${ids.location}-list`}>
          {localities.map((area) => (
            <option key={area.name} value={area.name}>{propertiesCount(area.listings)}</option>
          ))}
        </datalist>
        {error('location')}
      </div>

      {/* Screen readers hear the note from the live region above and as the
          pincode's description, so it is hidden from them here. */}
      {pinNote && (
        <p id={ids.note} className={`col-12 dh-pincode-note mb-0 ${pinNote.error ? 'text-danger' : ''}`} aria-hidden="true">
          {pinNote.text}
        </p>
      )}
    </>
  );
};

export default LocationFields;
