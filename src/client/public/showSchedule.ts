import type { StorefrontShow } from "../../shared/publicShows";
export { chicagoDay, type StorefrontShow } from "../../shared/publicShows";

// Calendar keys are already local dates. UTC formatting preserves the printed day.
const month = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const fullDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "full" });
const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" });
const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

export function showDate({ start, end }: StorefrontShow) {
  const first = new Date(start);
  const last = end && end !== start ? new Date(end) : null;
  const days = last ? weekday.format(first) + " \u2013 " + weekday.format(last) : weekday.format(first);
  return { first: shortDate.format(first), last: last && shortDate.format(last), days };
}

export function eventDates(show: StorefrontShow) {
  const first = fullDate.format(new Date(show.start));
  const last = show.end && show.end !== show.start ? fullDate.format(new Date(show.end)) : null;
  return { first, last };
}

export function eventStatus(show: StorefrontShow, today: string) {
  if ((show.end ?? show.start) < today) return "Past show";
  if (show.start < today) return "In progress";
  return show.start === today ? "Today" : "Upcoming";
}

export function upcomingSchedule(shows: readonly StorefrontShow[], today: string) {
  const [next, ...later] = shows
    .filter(show => eventStatus(show, today) !== "Past show")
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  const months = new Map<string, StorefrontShow[]>();
  for (const show of later) {
    const label = month.format(new Date(show.start));
    const group = months.get(label);
    if (group) group.push(show);
    else months.set(label, [show]);
  }
  return { next, months };
}
