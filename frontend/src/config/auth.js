const USER_KEY = "userInfo";
const TOKEN_KEY = "token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);

// Sessions saved before login tokens existed have a user but no token. They
// count as logged out, because the backend would reject every request.
export const getUser = () => {
  if (!getToken()) return null;
  try {
    return JSON.parse(localStorage.getItem(USER_KEY));
  } catch {
    return null;
  }
};

export const setSession = (token, user) => {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
};

export const updateStoredUser = (user) =>
  localStorage.setItem(USER_KEY, JSON.stringify(user));

export const clearSession = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
};

// Owners and agents ("listers") have properties listed under their name and
// get messages from buyers.
export const LISTER_TYPES = ["owner", "agent"];
export const isLister = (user) => LISTER_TYPES.includes(user?.userType);

// How each kind of account is named on the site.
export const ACCOUNT_LABELS = {
  user: "Buyer / Tenant",
  owner: "Property Owner",
  agent: "Agent",
  admin: "Administrator",
};

export const homePathFor = (user) => {
  if (user?.userType === "admin") return "/admin-dashboard";
  if (isLister(user)) return "/my-listings";
  return "/user-property";
};

// Where "Back to properties" goes: the admin's list, the user's search, or
// the public one (visitors, owners and agents).
export const propertiesPathFor = (user) => {
  if (user?.userType === "admin") return "/admin-list";
  if (user?.userType === "user") return "/user-property";
  return "/property";
};
