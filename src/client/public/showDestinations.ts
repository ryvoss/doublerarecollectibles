export { eventWebsite } from "../../shared/publicShows";
import type { StorefrontShow } from "./showSchedule";

export function venueDirections(show: StorefrontShow) {
  if (show.address?.trim()) {
    const url = new URL("https://www.google.com/maps/search/");
    url.searchParams.set("api", "1");
    url.searchParams.set("query", show.address);
    return url.href;
  }
  const { street, city, state, postalCode } = show;
  if (!street?.trim() || !city?.trim() || !state?.trim()) return null;
  const map = new URL("https://www.google.com/maps/search/");
  map.searchParams.set("api", "1");
  const region = [state, postalCode].filter(Boolean).join(" ");
  map.searchParams.set("query", [street, city, region].join(", "));
  return map.href;
}
