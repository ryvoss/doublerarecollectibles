import assert from "node:assert/strict";
import test from "node:test";
import { parsePublication, visitDefaults } from "./showPublication";

const show = { name: "Card Show", venue: "Hall", location: "Chicago", boothInfo: "B2", publicNote: "Welcome", notes: "Private", publicVisible: true };
const start = new Date("2027-01-31");

test("new visits copy only customer defaults and start hidden", () => {
  const first = visitDefaults(show);
  assert.equal(first.publicVisible, false);
  assert.equal(first.address, "Chicago");
  assert.equal("notes" in first, false);
  first.publicName = "Special";
  assert.equal(visitDefaults(show).publicName, "Card Show");
  assert.equal(parsePublication(first, start).data?.endDate, null);
});

test("publication accepts inclusive dates and rejects unsafe fields and links", () => {
  const details = { ...visitDefaults(show), publicVisible: true, officialUrl: "https://example.org/show" };
  for (const endDate of ["2027-01-31", "2027-02-02"]) {
    assert.equal(parsePublication({ ...details, endDate }, start).data?.endDate?.toISOString().slice(0, 10), endDate);
  }
  for (const invalid of [
    { endDate: "2027-01-30" }, { endDate: "2027-02-29" }, { publicName: " " },
    { officialUrl: "javascript:alert(1)" }, { officialUrl: "https://user@example.org" },
    { status: "ACTIVE" }, { notes: "private" }, { publicVisible: "false" }, { publicNote: "a".repeat(501) },
  ]) assert.ok(parsePublication({ ...details, ...invalid }, start).error);
});
