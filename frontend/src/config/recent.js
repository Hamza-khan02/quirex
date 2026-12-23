import { getUser } from "./auth";

// Properties this person opened recently, newest first, kept in this
// browser. Each account (and visitors) has its own list.
const MAX_RECENT = 8;

const keyFor = () => `recentlyViewed:${getUser()?._id ?? "guest"}`;

export const getRecentIds = () => {
  try {
    const ids = JSON.parse(localStorage.getItem(keyFor()));
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
};

export const recordView = (id) => {
  const ids = [id, ...getRecentIds().filter((item) => item !== id)].slice(0, MAX_RECENT);
  localStorage.setItem(keyFor(), JSON.stringify(ids));
};

// Forgets properties that no longer exist.
export const forgetRecent = (missing) =>
  localStorage.setItem(keyFor(), JSON.stringify(getRecentIds().filter((id) => !missing.includes(id))));

export const clearRecent = () => localStorage.removeItem(keyFor());
