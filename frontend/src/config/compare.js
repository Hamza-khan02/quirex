import { useSyncExternalStore } from "react";

// The properties picked for side-by-side comparison: up to three ids, kept
// in this browser (localStorage) so the list survives page loads. Every
// component using useCompareIds() updates when it changes, also in other
// tabs.
export const MAX_COMPARE = 3;
const KEY = "compareList";

const read = () => {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string").slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
};

let current = read();
const listeners = new Set();

const write = (ids) => {
  current = ids;
  localStorage.setItem(KEY, JSON.stringify(ids));
  listeners.forEach((listener) => listener());
};

const subscribe = (listener) => {
  listeners.add(listener);
  const onStorage = (event) => {
    if (event.key !== KEY) return;
    current = read();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};

export const useCompareIds = () => useSyncExternalStore(subscribe, () => current);

// Adds the property, or removes it if it is already there. Returns false
// when the list is full and nothing was added.
export const toggleCompare = (id) => {
  if (current.includes(id)) {
    write(current.filter((item) => item !== id));
    return true;
  }
  if (current.length >= MAX_COMPARE) return false;
  write([...current, id]);
  return true;
};

export const removeFromCompare = (ids) => write(current.filter((id) => !ids.includes(id)));

export const clearCompare = () => write([]);
