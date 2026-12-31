import type { StorefrontShow } from "./showSchedule";

// Only reviewed preview origins are allowed. Revisit the policy before accepting live URLs.
const approvedOrigins = new Set(["https://example.org"]);

export function eventWebsite(value?: string) {
  if (!value || !/^https:\/\/[^/]/i.test(value) || /[\\\s]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || !approvedOrigins.has(url.origin)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function venueDirections(show: StorefrontShow) {
  const { street, city, state, postalCode } = show;
  if (!street?.trim() || !city?.trim() || !state?.trim()) return null;
  const map = new URL("https://www.google.com/maps/search/");
  map.searchParams.set("api", "1");
  const region = [state, postalCode].filter(Boolean).join(" ");
  map.searchParams.set("query", [street, city, region].join(", "));
  return map.href;
}
