import React, { useEffect, useRef } from 'react';
import L, { createMap, pinIcon, removeMap } from './leaflet';
import { ZOOM_FOR, RADIUS_FOR } from '../../config/map';

// Where one property is. An exact pin gets a marker; an approximate point
// (the middle of its pincode or city) a dashed circle around the area.
const PlaceMap = ({ point, title }) => {
  const container = useRef(null);
  const { lat, lng, approximate, level } = point;

  useEffect(() => {
    const map = createMap(container.current);
    const centre = [lat, lng];
    if (!approximate) {
      L.marker(centre, { icon: pinIcon(), title, keyboard: false }).addTo(map);
      map.setView(centre, ZOOM_FOR.pin);
    } else if (RADIUS_FOR[level]) {
      const area = L.circle(centre, {
        radius: RADIUS_FOR[level],
        color: '#3D68A8',
        weight: 2,
        dashArray: '6 6',
        fillColor: '#3D68A8',
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(map);
      map.fitBounds(area.getBounds(), { padding: [24, 24] });
    } else {
      map.setView(centre, ZOOM_FOR[level] ?? ZOOM_FOR.state);
    }
    return () => removeMap(map);
  }, [lat, lng, approximate, level, title]);

  return <div ref={container} className="dh-map dh-map-md" role="region" aria-label={`Map showing where ${title} is`} />;
};

export default PlaceMap;
