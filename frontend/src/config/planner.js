// The AI Home Planner: its form's choices, how rooms are drawn, the rough
// building costs and the plan kept in this browser. The plan itself comes
// from the API (Backend/utils/homePlanner.js).
import { useEffect, useState } from 'react';
import { api } from './api';

export const KINDS = [
  { value: 'plot', label: 'Empty plot', hint: 'Land to build a house on' },
  { value: 'flat', label: 'Empty flat', hint: 'A flat or home to furnish' },
];

export const FACINGS = ['north', 'east', 'south', 'west'];

export const EXTRAS = [
  { value: 'parking', label: 'Car parking', plotOnly: true },
  { value: 'garden', label: 'Garden', plotOnly: true },
  { value: 'puja', label: 'Puja room' },
  { value: 'study', label: 'Study' },
  { value: 'dining', label: 'Dining area' },
  { value: 'balcony', label: 'Balcony' },
  { value: 'store', label: 'Store room' },
  { value: 'utility', label: 'Utility / wash area' },
];

export const STYLES = [
  { value: 'modern', label: 'Modern' },
  { value: 'traditional', label: 'Traditional Indian' },
  { value: 'minimal', label: 'Minimal' },
  { value: 'luxury', label: 'Luxury' },
];

// Rough costs in rupees per sq ft of built-up area: building the house
// (structure, walls, flooring, plumbing, wiring) and furnishing it
// (modular kitchen, wardrobes, furniture, lights). They vary a lot between
// cities and builders; change them here.
export const BUDGETS = [
  { value: 'basic', label: 'Basic', build: [1500, 1800], interior: [600, 900] },
  { value: 'standard', label: 'Standard', build: [1800, 2300], interior: [1000, 1500] },
  { value: 'premium', label: 'Premium', build: [2500, 3500], interior: [1800, 3000] },
];

// The same limits as the API's (LIMITS in Backend/utils/homePlanner.js).
export const LIMITS = {
  plot: { side: [12, 150], area: 15000, floors: 3 },
  flat: { side: [12, 100], area: 6000, floors: 1 },
};
export const MAX_ROOMS = 6;
export const MAX_NOTES = 300;
export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp,image/gif';
// The API takes files up to 5 MB.
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

// Whether the server has its AI switched on: null while asking, then true
// or false. Asked once per page load.
let aiStatus;
export const useAiEnabled = () => {
  const [enabled, setEnabled] = useState(null);
  useEffect(() => {
    let live = true;
    aiStatus ??= api.get('/api/assistant/status').then((response) => response?.data?.data?.enabled === true);
    aiStatus.then((value) => live && setEnabled(value));
    return () => {
      live = false;
    };
  }, []);
  return enabled;
};

// How each room type is named and filled in the drawings. `open` areas have
// no walls or roof of their own.
export const ROOM_LOOK = {
  living: { label: 'Living room', fill: '#ECEBFB' },
  dining: { label: 'Dining', fill: '#ECEBFB' },
  foyer: { label: 'Foyer', fill: '#F3F2FC' },
  passage: { label: 'Passage', fill: '#F6F5FC' },
  bedroom: { label: 'Bedroom', fill: '#E2EDFB' },
  dressing: { label: 'Dressing', fill: '#E2EDFB' },
  study: { label: 'Study', fill: '#E2EDFB' },
  kitchen: { label: 'Kitchen', fill: '#FCE8DF' },
  utility: { label: 'Utility', fill: '#FCEFE9' },
  store: { label: 'Store', fill: '#F3EFEA' },
  bathroom: { label: 'Bathroom', fill: '#DDF1EE' },
  puja: { label: 'Puja', fill: '#FBF0D9' },
  staircase: { label: 'Staircase', fill: '#ECEBF2' },
  balcony: { label: 'Balcony', fill: '#EDF4E6' },
  terrace: { label: 'Terrace', fill: '#F1F5EC', open: true },
  garden: { label: 'Garden', fill: '#D8EDD2', open: true },
  parking: { label: 'Parking', fill: '#F1F1F5', open: true },
  open: { label: 'Open space', fill: '#F6F6F9', open: true },
};
export const isOpen = (room) => Boolean(ROOM_LOOK[room.type]?.open);

// 12.5 -> 12'6"
export const feetInches = (feet) => {
  const inches = Math.round(feet * 12);
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
};
export const sizeText = (room) => `${feetInches(room.w)} × ${feetInches(room.h)}`;
export const sqft = (value) => `${Math.round(value).toLocaleString('en-IN')} sq ft`;

// What building and furnishing the plan might cost, in rupees: { build,
// interior } as [low, high]; a flat is only furnished.
export const planCosts = (plan) => {
  const budget = BUDGETS.find((item) => item.value === plan.request.budget) ?? BUDGETS[1];
  const range = ([low, high]) => [plan.builtUp * low, plan.builtUp * high];
  return {
    budget,
    build: plan.kind === 'plot' ? range(budget.build) : null,
    interior: range(budget.interior),
  };
};

// Common Indian plot sizes, to fill in a listing's plot from its area.
const PLOT_SIZES = {
  600: [20, 30], 800: [20, 40], 1000: [25, 40], 1200: [30, 40], 1500: [30, 50],
  1800: [30, 60], 2000: [40, 50], 2400: [40, 60], 3000: [50, 60], 4000: [50, 80],
};
// A width and depth for an area in sq ft: a common plot size, or a
// rectangle about 4 by 5.
export const sizeForArea = (area) => {
  if (PLOT_SIZES[area]) return PLOT_SIZES[area];
  const width = Math.max(12, Math.round(Math.sqrt(area * 0.8)));
  return [width, Math.max(12, Math.round(area / width))];
};

// Phone photos are often bigger than the 5 MB the API takes: a JPEG copy at
// most 1600 px on its longest side is plenty for the AI to see the place.
export const shrinkPhoto = async (file) => {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 1.5 * 1024 * 1024) {
      bitmap.close?.();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob ? new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' }) : file;
  } catch {
    // A photo the browser can't read goes as it is; the API says if it can't use it.
    return file;
  }
};

// Asks the API for a plan: { plan } or { error }. A plan can take a minute
// or two; `signal` cancels it.
export const requestPlan = async (form, photo, signal) => {
  const body = new FormData();
  for (const [key, value] of Object.entries(form)) {
    for (const item of Array.isArray(value) ? value : [value]) body.append(key, String(item));
  }
  if (photo) body.append('photo', photo);
  const response = await api.post('/api/home-planner', body, { signal });
  if (response?.data?.code == 200) return { plan: response.data.data.plan };
  return { error: response?.data?.message || 'The AI could not design this home. Please try again.' };
};

// The last plan and form, kept in this browser so they survive a reload or
// a trip to the login page.
const PLAN_KEY = 'dh-home-plan';
const FORM_KEY = 'dh-home-planner-form';
const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // Private mode or full storage: the plan just isn't kept.
  }
};
export const loadPlan = () => {
  const plan = read(PLAN_KEY);
  return Array.isArray(plan?.floors) && plan.request ? plan : null;
};
export const savePlan = (plan) => write(PLAN_KEY, plan);
export const loadForm = () => read(FORM_KEY);
export const saveForm = (form) => write(FORM_KEY, form);
