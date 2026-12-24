// Leaflet set up the same way for every map. Only the map components import
// this file, so Leaflet loads with the first map a visitor opens.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { TILE_URL, TILE_ATTRIBUTION, MAX_ZOOM, INDIA } from '../../config/map';

// A map in `element` showing all of India. The mouse wheel zooms only after
// the map is clicked or focused, so scrolling the page doesn't get stuck.
export const createMap = (element) => {
  const map = L.map(element, { scrollWheelZoom: false, zoomControl: true });
  L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: MAX_ZOOM }).addTo(map);
  map.setView([INDIA.lat, INDIA.lng], INDIA.zoom);
  const wake = () => map.scrollWheelZoom.enable();
  map.once('click', wake);
  map.once('focus', wake);
  return map;
};

// Takes a map off the page. Leaflet 1.9 finishes a zoom animation from a
// timer, which throws if the map has been removed by then (as when a visitor
// leaves the page while the map zooms in), so a running zoom is marked as
// over first.
export const removeMap = (map) => {
  map._animatingZoom = false;
  map.remove();
};

// Builds an element without HTML strings, so text from listings can never
// become markup: el('a', { href, className, text }, [children]).
export const el = (tag, props = {}, children = []) => {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name === 'text') node.textContent = value;
    else if (name === 'className') node.className = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
};

// The teardrop pin for an exact spot.
export const pinIcon = () =>
  L.divIcon({
    className: 'dh-map-pin',
    html: el('span', { className: 'dh-map-pin-head' }),
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -30],
  });

export default L;
