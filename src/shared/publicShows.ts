export type StorefrontShow = {
  id: string;
  slug: string;
  name: string;
  // Inclusive Chicago calendar days (YYYY-MM-DD), not UTC event timestamps.
  start: string;
  end?: string;
  address?: string;
  city?: string;
  state?: string;
  hours?: string;
  venue?: string;
  street?: string;
  postalCode?: string;
  admission?: string;
  website?: string;
  booth?: string;
  notes?: string;
};

const businessDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
});

export function chicagoDay(now: Date) {
  const parts = Object.fromEntries(businessDay.formatToParts(now).map(part => [part.type, part.value]));
  return [parts.year, parts.month, parts.day].join("-");
}

export type PublicShows = { shows: StorefrontShow[] };

type CalendarRow = {
  id: number;
  visitDate: Date | string;
  endDate: Date | string | null;
  publicName: string | null;
  eventHours: string | null;
  venue: string | null;
  address: string | null;
  admission: string | null;
  officialUrl: string | null;
  boothInfo: string | null;
  publicNote: string | null;
};

function calendarDate(value: string | Date) {
  return (typeof value === "string" ? value : value.toISOString()).slice(0, 10);
}

export function publicOccurrence(row: CalendarRow): StorefrontShow {
  const slug = "visit-" + row.id;
  return {
    id: slug, slug, name: row.publicName?.trim() ?? "", start: calendarDate(row.visitDate),
    end: row.endDate ? calendarDate(row.endDate) : undefined, hours: row.eventHours ?? undefined,
    venue: row.venue ?? undefined, address: row.address ?? undefined, admission: row.admission ?? undefined,
    website: eventWebsite(row.officialUrl ?? undefined) ?? undefined, booth: row.boothInfo ?? undefined, notes: row.publicNote ?? undefined,
  };
}

// Customer links are entered by an authenticated publisher. Never render credentials or local destinations.
export function eventWebsite(value?: string) {
  if (!value || !/^https:\/\/[^/]/i.test(value) || /[\\\s]/.test(value) || !URL.canParse(value)) return null;
  const url = new URL(value);
  const host = url.hostname;
  if (url.username || url.password || url.port || !host.includes(".") ||
      /(?:^|\.)(localhost|local|internal|test|invalid)$|\.$|^\[|^[\d.]+$/i.test(host)) return null;
  return url.href;
}
