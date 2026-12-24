import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import L, { createMap, el, removeMap } from './leaflet';
import { shortPrice, pointNote } from '../../config/map';
import { formatPrice, formatPlace, STATUS_LABELS } from '../../config/property';
import { currentRupeeRate, rupeePrice } from '../../config/currency';
import { getImageUrl } from '../../config/api';

// Properties that share a point (the same pin, or the middle of the same
// pincode) go under one marker.
const groupByPoint = (items) => {
  const groups = new Map();
  for (const item of items) {
    const { lat, lng, approximate } = item.mapPoint;
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    if (!groups.has(key)) groups.set(key, { key, lat, lng, approximate, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()];
};

const markerLabel = (group) => {
  const [first] = group.items;
  return group.items.length > 1 ? `${group.items.length} properties` : shortPrice(first.price, first.listingType);
};

// What a screen reader or a hovering mouse is told about a marker.
const markerTitle = (group) =>
  group.items.length > 1
    ? `${group.items.length} properties: ${group.items.map((p) => p.title).join(', ')}`
    : `${group.items[0].title}, ${formatPrice(group.items[0].price, group.items[0].listingType)}`;

// A tag on the map. Dashed when the point is only the middle of a pincode,
// city or state; faded when every property there is taken.
const tagIcon = (label, { approximate, taken, cluster = false }) => {
  const classes = ['dh-map-tag', approximate && 'is-approximate', taken && 'is-taken', cluster && 'is-cluster'].filter(Boolean).join(' ');
  // The popup opens above the tag, not over it.
  return L.divIcon({
    className: 'dh-map-marker',
    html: el('span', { className: classes, text: label }),
    iconSize: null,
    popupAnchor: [0, -36],
  });
};

const allTaken = (items) => items.every((p) => p.status !== 'available');

// Tags closer than this on screen, in pixels, would cover each other: they
// become one tag that zooms in on them.
const CLUSTER_DISTANCE = 48;
// Room around a group when zooming in on it.
const CLUSTER_PADDING = 90;
const POPUP_OPTIONS = { maxWidth: 300, minWidth: 220 };
// A popup of its own opens where the tag's popup would: above the tag.
const OVER_TAG = [0, -29];

// The groups at a zoom (the map's own by default), with neighbours on screen
// together.
const clusterGroups = (map, groups, zoom = map.getZoom()) => {
  const clusters = [];
  for (const group of groups) {
    const point = map.project([group.lat, group.lng], zoom);
    const near = clusters.find((cluster) => cluster.point.distanceTo(point) < CLUSTER_DISTANCE);
    if (near) near.groups.push(group);
    else clusters.push({ point, groups: [group] });
  }
  return clusters;
};

// The popup: a small card per property, each opening its page.
const popupFor = (group, open) => {
  const rate = currentRupeeRate();
  const list = el('ul', { className: 'dh-map-popup-list' });
  for (const property of group.items) {
    const rupees = rupeePrice(property.price, property.listingType, rate);
    const link = el('a', { className: 'dh-map-popup-item', href: `/property/${property._id}` }, [
      property.pic ? el('img', { src: getImageUrl(property.pic), alt: '', loading: 'lazy' }) : null,
      el('span', { className: 'dh-map-popup-text' }, [
        el('strong', { text: property.title }),
        el('span', { className: 'dh-map-popup-price', text: formatPrice(property.price, property.listingType) }),
        rupees ? el('span', { className: 'dh-map-popup-inr', text: rupees }) : null,
        el('span', { className: 'dh-map-popup-place', text: formatPlace(property) }),
        property.status !== 'available'
          ? el('span', { className: 'dh-map-popup-status', text: STATUS_LABELS[property.status] ?? property.status })
          : null,
      ]),
    ]);
    // Opens the page inside the app; Ctrl/Cmd-click still opens a new tab.
    link.addEventListener('click', (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open(property._id);
    });
    list.append(el('li', {}, [link]));
  }
  const popup = el('div', { className: 'dh-map-popup' }, [list]);
  if (group.approximate) {
    const first = group.items[0];
    popup.append(el('p', { className: 'dh-map-popup-note', text: `Approximate: shown at ${pointNote(first.mapPoint, first)}.` }));
  }
  return popup;
};

// The search results on a map: `items` from /api/property-map, each with
// its `mapPoint`. The map fits around them whenever they change.
const PropertiesMap = ({ items }) => {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  const container = useRef(null);
  const mapRef = useRef(null);
  const groupsRef = useRef([]);
  // Draws the tags for the current zoom; `force` after the items change.
  const drawRef = useRef(() => {});

  useEffect(() => {
    navigateRef.current = navigate;
  });

  useEffect(() => {
    const map = createMap(container.current);
    const layer = L.layerGroup().addTo(map);
    const open = (id) => navigateRef.current(`/property/${id}`);
    const add = (marker, title) => {
      layer.addLayer(marker);
      marker.getElement()?.setAttribute('aria-label', title);
    };

    // Which groups went together last time: when that hasn't changed the tags
    // stay, and so does an open popup.
    let drawn = null;
    drawRef.current = (force = false) => {
      const clusters = clusterGroups(map, groupsRef.current);
      const shape = clusters.map((cluster) => cluster.groups.map((group) => group.key).join('+')).join('|');
      if (!force && shape === drawn) return;
      drawn = shape;
      map.closePopup();
      layer.clearLayers();
      for (const { groups } of clusters) {
        if (groups.length === 1) {
          const [group] = groups;
          const title = markerTitle(group);
          const marker = L.marker([group.lat, group.lng], {
            icon: tagIcon(markerLabel(group), { approximate: group.approximate, taken: allTaken(group.items) }),
            title,
            riseOnHover: true,
          });
          marker.bindPopup(() => popupFor(group, open), POPUP_OPTIONS);
          add(marker, title);
        } else {
          const items = groups.flatMap((group) => group.items);
          const bounds = L.latLngBounds(groups.map((group) => [group.lat, group.lng]));
          const approximate = groups.every((group) => group.approximate);
          const title = `${items.length} properties close together: ${items.map((p) => p.title).join(', ')}`;
          const marker = L.marker(bounds.getCenter(), {
            icon: tagIcon(`${items.length} properties`, { approximate, taken: allTaken(items), cluster: true }),
            title,
            riseOnHover: true,
          });
          // Zooms in until the tags part. When they would cover each other
          // even fully zoomed in (a few metres apart), lists them all instead.
          marker.on('click', () => {
            if (clusterGroups(map, groups, map.getMaxZoom()).length > 1) {
              map.fitBounds(bounds, { padding: [CLUSTER_PADDING, CLUSTER_PADDING] });
            } else {
              L.popup({ ...POPUP_OPTIONS, offset: OVER_TAG })
                .setLatLng(marker.getLatLng())
                .setContent(popupFor({ approximate, items }, open))
                .openOn(map);
            }
          });
          add(marker, title);
        }
      }
    };
    map.on('zoomend', () => drawRef.current());
    mapRef.current = map;
    return () => {
      removeMap(map);
      mapRef.current = null;
      drawRef.current = () => {};
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    groupsRef.current = groupByPoint(items);
    const points = groupsRef.current.map((group) => [group.lat, group.lng]);
    // Without animation, so the tags are grouped for the final zoom.
    if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [56, 56], maxZoom: 13, animate: false });
    drawRef.current(true);
  }, [items]);

  return <div ref={container} className="dh-map dh-map-lg" role="region" aria-label="Map of the properties found" />;
};

export default PropertiesMap;
