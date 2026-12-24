import React, { useEffect, useRef } from 'react';
import L, { createMap, pinIcon, removeMap } from './leaflet';
import { ZOOM_FOR, roundCoordinate } from '../../config/map';

// A map for placing a property's pin: a click drops the pin, dragging moves
// it. `pin` is { lat, lng } or null; `centre` ({ lat, lng, zoom }) is shown
// while there is no pin. `onChange(lat, lng)` gets the new spot.
const PinPicker = ({ pin, centre, onChange }) => {
  const container = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  // Set while a change comes from the map itself, which then stays where
  // it is; a pin typed into the boxes is brought into view instead.
  const fromMap = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const map = createMap(container.current);
    map.on('click', (event) => {
      fromMap.current = true;
      onChangeRef.current(roundCoordinate(event.latlng.lat), roundCoordinate(event.latlng.lng));
    });
    mapRef.current = map;
    return () => {
      removeMap(map);
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  const lat = pin?.lat ?? null;
  const lng = pin?.lng ?? null;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (lat === null || lng === null) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    } else {
      const marker = L.marker([lat, lng], { icon: pinIcon(), draggable: true, keyboard: false, title: 'The property: drag to move' });
      marker.on('dragend', () => {
        const spot = marker.getLatLng();
        fromMap.current = true;
        onChangeRef.current(roundCoordinate(spot.lat), roundCoordinate(spot.lng));
      });
      markerRef.current = marker.addTo(map);
    }
    if (!fromMap.current) map.setView([lat, lng], Math.max(map.getZoom(), ZOOM_FOR.pin - 1));
    fromMap.current = false;
  }, [lat, lng]);

  // Without a pin, show the chosen place.
  const hasPin = lat !== null && lng !== null;
  useEffect(() => {
    if (hasPin || !mapRef.current) return;
    mapRef.current.setView([centre.lat, centre.lng], centre.zoom);
  }, [hasPin, centre.lat, centre.lng, centre.zoom]);

  return (
    <div
      ref={container}
      className="dh-map dh-map-md dh-map-picker"
      role="region"
      aria-label="Map for placing the property's pin. Click to drop the pin, or type the coordinates below."
    />
  );
};

export default PinPicker;
