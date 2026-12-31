import assert from "node:assert/strict";
import test from "node:test";
import { PUBLIC_SITE_DEFAULTS } from "../../shared/publicSite";
import { normalizeHomepageSections, toPublicSiteSettings } from "./publicContracts";

test("public site settings mapping exposes exactly the intended content fields", () => {
  const source = {
    ...PUBLIC_SITE_DEFAULTS,
    id: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    internalNotes: "never public",
  };
  const result = toPublicSiteSettings(source);
  assert.deepEqual(Object.keys(result).sort(), Object.keys(PUBLIC_SITE_DEFAULTS).sort());
  assert.doesNotMatch(JSON.stringify(result), /internalNotes|createdAt|updatedAt/);
});

test("homepage section normalization preserves valid ordering and restores missing safe defaults", () => {
  const sections = normalizeHomepageSections([
    { key: "CONTACT", visible: false },
    { key: "HERO", visible: true },
    { key: "NOT_REAL", visible: true },
  ]);
  assert.deepEqual(sections.slice(1, 3), [
    { key: "CONTACT", visible: false },
    { key: "HERO", visible: true },
  ]);
  assert.deepEqual(sections[0], { key: "UPDATES", visible: true });
  assert.equal(sections.length, 7);
  assert.equal(new Set(sections.map((section) => section.key)).size, 7);
});

test("the legacy default layout upgrades to inventory-first while preserving visibility", () => {
  const sections = normalizeHomepageSections([
    { key: "HERO", visible: false }, { key: "MERCHANDISING", visible: true },
    { key: "COMING_SOON", visible: false }, { key: "NEXT_SHOW", visible: true },
    { key: "BUY_SELL_TRADE", visible: true }, { key: "CONTACT", visible: false },
  ]);
  assert.deepEqual(sections.map((section) => section.key), ["UPDATES", "MERCHANDISING", "COMING_SOON", "NEXT_SHOW", "BUY_SELL_TRADE", "HERO", "CONTACT"]);
  assert.equal(sections.find((section) => section.key === "HERO")?.visible, false);
  assert.equal(sections.find((section) => section.key === "CONTACT")?.visible, false);
});
