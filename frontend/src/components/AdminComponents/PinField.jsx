import React, { Suspense, lazy, useEffect, useState } from 'react';
import { placeCentre } from '../../config/locations';
import { INDIA, distanceKm, insideIndia } from '../../config/map';

// Leaflet loads only on the form.
const PinPicker = lazy(() => import('../map/PinPicker'));

// How far a pin may be from the middle of its pincode or district before
// the form asks the admin to check it, in kilometres.
const NEAR_ENOUGH = { pincode: 50, city: 120 };

// "18.5362, 73.8939" (as Google Maps copies a point) -> [18.5362, 73.8939]
const COORDINATES = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

// The middle of the chosen place, for the map while there is no pin.
const usePlaceCentre = ({ state, city, pincode }) => {
  const [centre, setCentre] = useState({ ...INDIA, level: 'india', name: 'India' });
  useEffect(() => {
    let current = true;
    placeCentre({ state, city, pincode }).then((found) => {
      if (current) setCentre(found);
    });
    return () => {
      current = false;
    };
  }, [state, city, pincode]);
  return centre;
};

// The property's exact spot, optional: a map to click or drag the pin on,
// and the coordinates as text for typing or pasting. `lat` and `lng` are
// strings ('' for no pin); `onChange(lat, lng)` gets new ones.
const PinField = ({ lat, lng, place, onChange, error }) => {
  const centre = usePlaceCentre(place);
  const latValue = String(lat ?? '').trim();
  const lngValue = String(lng ?? '').trim();
  const pin =
    latValue && lngValue && Number.isFinite(Number(latValue)) && Number.isFinite(Number(lngValue)) && insideIndia(Number(latValue), Number(lngValue))
      ? { lat: Number(latValue), lng: Number(lngValue) }
      : null;
  const far = pin && NEAR_ENOUGH[centre.level] ? distanceKm(pin, centre) : 0;
  const warning = far > NEAR_ENOUGH[centre.level] ? `This pin is ${Math.round(far)} km from the middle of ${centre.name}. Check that it is in the right place.` : '';

  // Pasting "lat, lng" into either box fills both.
  const paste = (event) => {
    const match = COORDINATES.exec(event.clipboardData.getData('text'));
    if (!match) return;
    event.preventDefault();
    onChange(match[1], match[2]);
  };

  return (
    <fieldset className="col-12 dh-pin-field">
      <legend className="form-label">Map pin (optional)</legend>
      <p className="form-text mb-0" id="pf-pin-help">
        Click the map where the property is, then drag the pin to adjust it, or paste its coordinates from Google Maps.
        Without a pin, maps show the middle of the pincode or city.
      </p>
      <Suspense fallback={<div className="dh-map dh-map-md dh-map-loading">Loading the map…</div>}>
        <PinPicker pin={pin} centre={centre} onChange={(newLat, newLng) => onChange(String(newLat), String(newLng))} />
      </Suspense>
      <div className="row g-2 align-items-end">
        <div className="col-sm-4 col-6">
          <label htmlFor="pf-lat" className="form-label">Latitude</label>
          <input
            id="pf-lat"
            value={latValue}
            onChange={(event) => onChange(event.target.value, lngValue)}
            onPaste={paste}
            className="form-control"
            inputMode="decimal"
            autoComplete="off"
            placeholder="e.g. 18.5362"
            aria-describedby="pf-pin-help"
            aria-invalid={error ? true : undefined}
          />
        </div>
        <div className="col-sm-4 col-6">
          <label htmlFor="pf-lng" className="form-label">Longitude</label>
          <input
            id="pf-lng"
            value={lngValue}
            onChange={(event) => onChange(latValue, event.target.value)}
            onPaste={paste}
            className="form-control"
            inputMode="decimal"
            autoComplete="off"
            placeholder="e.g. 73.8939"
            aria-describedby="pf-pin-help"
            aria-invalid={error ? true : undefined}
          />
        </div>
        <div className="col-sm-4">
          <button type="button" className="btn btn-outline-secondary w-100" onClick={() => onChange('', '')} disabled={!latValue && !lngValue}>
            Remove pin
          </button>
        </div>
      </div>
      {error && <p className="text-danger mb-0 mt-1">{error}</p>}
      {!error && warning && <p className="dh-pin-warning" role="status">{warning}</p>}
    </fieldset>
  );
};

export default PinField;
