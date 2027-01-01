import assert from "node:assert/strict";
import test from "node:test";
import { eventWebsite, venueDirections } from "./showDestinations";
import { chicagoDay, eventStatus, eventDates, showDate, upcomingSchedule } from "./showSchedule";
import type { StorefrontShow } from "./showSchedule";

test("Show eligibility changes at Chicago midnight in winter and daylight time", () => {
  assert.equal(chicagoDay(new Date("2027-01-01T05:59:59Z")), "2026-12-31");
  assert.equal(chicagoDay(new Date("2027-01-01T06:00:00Z")), "2027-01-01");
  assert.equal(chicagoDay(new Date("2026-07-01T04:59:59Z")), "2026-06-30");
  assert.equal(chicagoDay(new Date("2026-07-01T05:00:00Z")), "2026-07-01");
});

test("An ongoing show is listed once through its last day, ahead of future shows", () => {
  const weekend = { id: "weekend", slug: "weekend", name: "Weekend", start: "2026-01-31", end: "2026-02-02" };
  const sameDay = { id: "today", slug: "today", name: "Local", start: "2026-02-02" };
  const shows = [sameDay, { id: "old", slug: "old", name: "Past", start: "2026-01-20" }, weekend];
  const { next, months } = upcomingSchedule(shows, "2026-02-02");
  assert.equal(next, weekend);
  assert.deepEqual([...months], [["February 2026", [sameDay]]]);
  assert.equal(upcomingSchedule(shows, "2026-02-03").next, undefined);
  assert.equal(upcomingSchedule([], "2026-02-01").months.size, 0);
  assert.equal(showDate(weekend).first, "Jan 31");
  assert.equal(showDate(weekend).last, "Feb 2");
  assert.equal(showDate(weekend).days, "Saturday \u2013 Monday");
  assert.deepEqual(showDate(sameDay), { first: "Feb 2", last: null, days: "Monday" });
});

test("The first occurrence is removed only once and remaining groups follow the start month and year", () => {
  const shows: StorefrontShow[] = [
    {id: "next-year", slug: "next-year", name: "Annual", start: "2027-12-01"},
    {id: "crossing", slug: "crossing", name: "Holiday", start: "2026-12-31", end: "2027-01-01"},
    {id: "first", slug: "first", name: "A", start: "2026-12-10"},
    {id: "second", slug: "second", name: "B", start: "2026-12-10"},
    {id: "new-year", slug: "new-year", name: "Winter", start: "2027-01-10"},
  ];
  const { next, months } = upcomingSchedule(shows, "2026-12-01");
  assert.equal(next?.id, "first");
  assert.deepEqual([...months].map(([label, entries]) => [label, entries.map(entry => entry.id)]), [
    ["December 2026", ["second", "crossing"]],
    ["January 2027", ["new-year"]],
    ["December 2027", ["next-year"]],
  ]);
  assert.equal(shows[0]?.id, "next-year");
});

test("The occurrence retains local calendar endpoints and stops at the end of the final day", () => {
  const show = { id: "holiday", slug: "holiday-01", name: "Holiday", start: "2026-12-31", end: "2027-01-01" };
  assert.deepEqual(eventDates(show), { first: "Thursday, December 31, 2026", last: "Friday, January 1, 2027" });
  assert.equal(eventStatus(show, "2026-12-30"), "Upcoming");
  assert.equal(eventStatus(show, show.start), "Today");
  assert.equal(eventStatus(show, "2027-01-01"), "In progress");
  assert.equal(eventStatus(show, "2027-01-02"), "Past show");
  assert.equal(eventDates({ ...show, end: show.start }).last, null);
});

test("HTTPS event links support live organizer domains and reject credentials and local destinations", () => {
  assert.equal(eventWebsite("https://cards.example.com/weekend"), "https://cards.example.com/weekend");
  assert.equal(eventWebsite("https://example.org/show?visit=2"), "https://example.org/show?visit=2");
  for (const url of [undefined, "", "/shows", "//example.org", "javascript:alert(1)", "http://example.org",
    "https://example.org.evil.test", "https://user:secret@example.org", "https://example.org:444",
    "https://example.org@127.0.0.1", "https://localhost", "https://example.org:bad", "https://example.org\\@test.org"]) {
    assert.equal(eventWebsite(url), null);
  }
});

test("Directions require a complete location and encode the address as one map query", () => {
  const show = { id: "sample", slug: "sample-01", name: "Sample", start: "2027-01-01", city: "Madison", state: "WI" };
  assert.equal(venueDirections(show), null);
  assert.equal(venueDirections({ ...show, street: "  " }), null);
  const map = new URL(venueDirections({ ...show, street: "15 Main St #4 & West", postalCode: "53703" })!);
  assert.equal(map.origin, "https://www.google.com");
  assert.equal(map.searchParams.get("api"), "1");
  assert.equal(map.searchParams.get("query"), "15 Main St #4 & West, Madison, WI 53703");
  assert.equal(map.hash, "");
});

test("Published addresses stay in one directions query", () => {
  const address = "12 Main St #17 & West, Madison, WI 53703";
  const link = venueDirections({ id: "visit-1", slug: "visit-1", name: "Weekend", start: "2027-02-01", address });
  assert.equal(new URL(link!).searchParams.get("query"), address);
});
