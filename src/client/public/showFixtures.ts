import type { StorefrontShow } from "./showSchedule";

// Relative dates keep this private preview usable across month and year boundaries.
// IDs describe occurrences and do not depend on the displayed dates or array order.
function previewShows(today: string): StorefrontShow[] {
  const anchor = new Date(today);
  const day = (offset: number) => new Date(Date.UTC(
    anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate() + offset,
  )).toISOString().slice(0, 10);
  const next = new Date(day(1));
  const date = (months: number, number: number) => new Date(Date.UTC(
    next.getUTCFullYear(), next.getUTCMonth() + months, number,
  )).toISOString().slice(0, 10);

  return [
    {
      id: "preview-river", slug: "riverfront-weekend-01",
      name: "Riverfront Card Weekend",
      start: date(1, 16), end: date(1, 17), city: "Davenport", state: "IA",
      hours: "10 AM to 4 PM each day",
      venue: "Riverfront Exhibition Hall", street: "420 Sample Avenue", postalCode: "52801",
      admission: "$5 per day", booth: "B12",
      notes: "Our table is in the second aisle, across from the registration desk.",
    },
    {
      id: "preview-lakeside", slug: "lakeside-madison-01",
      name: "Lakeside Card Show",
      start: day(1), city: "Madison", state: "WI", hours: "9 AM to 3 PM",
      venue: "Lakeside Community Hall", street: "151 Example Street", postalCode: "53703",
      admission: "Free admission", website: "https://example.org/",
      booth: "Table 18", notes: "Use the east entrance. Our table is beside the main aisle.",
    },
    {
      id: "preview-lakeside-return", slug: "lakeside-madison-02",
      name: "Lakeside Card Show",
      start: date(2, 22), city: "Madison", state: "WI", hours: "10 AM to 4 PM",
      venue: "Madison Collectors Hall", booth: "Table 6",
    },
    {
      id: "preview-past", slug: "old-town-exchange-01",
      name: "Old Town Card Exchange",
      start: day(-8), end: day(-7), city: "Chicago", state: "IL",
    },
    {
      id: "preview-midwest", slug: "midwest-trading-01",
      name: "Midwest Trading Card & Collectibles Show",
      start: date(2, 0), end: date(2, 1), city: "Rockford", state: "IL",
      venue: "Midwest Exhibition Center",
      hours: "First day 10 AM to 6 PM, second day 10 AM to 3 PM",
    },
    {
      id: "preview-community", slug: "community-card-exchange-01",
      name: "Community Card Exchange",
      start: date(1, 7),
    },
    {
      id: "preview-capital", slug: "capital-city-01",
      name: "Capital City Collectors Show",
      start: date(2, 10), city: "Springfield", state: "IL", hours: "10 AM to 5 PM",
    },
  ];
}

export const showsForPreview = import.meta.env.DEV
  && (import.meta.env.MODE === "development" || import.meta.env.MODE === "test")
  ? previewShows
  : undefined;
