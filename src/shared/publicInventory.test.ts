import assert from "node:assert/strict";
import test from "node:test";
import {
  isRecentPriceDrop,
  resolvePublicPriceUpdate,
  suggestedCompareAtPrice,
} from "./publicInventory";

const now = new Date("2026-10-14T12:00:00.000Z");

test("recent price drops require a lower public price and a timestamp within 30 days", () => {
  assert.equal(isRecentPriceDrop({
    publicPrice: 39,
    compareAtPrice: 45,
    priceUpdatedAt: new Date("2026-10-01T12:00:00.000Z"),
  }, now), true);
  assert.equal(isRecentPriceDrop({
    publicPrice: 39,
    compareAtPrice: 45,
    priceUpdatedAt: new Date("2026-09-01T12:00:00.000Z"),
  }, now), false);
  assert.equal(isRecentPriceDrop({
    publicPrice: 46,
    compareAtPrice: 45,
    priceUpdatedAt: now,
  }, now), false);
});

test("admin price changes preserve meaningful references and do not badge increases", () => {
  assert.equal(suggestedCompareAtPrice(45, 39, null), 45);
  assert.equal(suggestedCompareAtPrice(45, 39, 50), 50);
  assert.equal(suggestedCompareAtPrice(45, 46, null), null);
  const lowered = resolvePublicPriceUpdate({
    publicPrice: 45,
    compareAtPrice: null,
    priceUpdatedAt: null,
  }, { publicPrice: 39 }, now);
  assert.deepEqual(lowered, {
    publicPrice: 39,
    compareAtPrice: 45,
    priceUpdatedAt: now,
  });

  const preserved = resolvePublicPriceUpdate({
    publicPrice: 45,
    compareAtPrice: 50,
    priceUpdatedAt: null,
  }, { publicPrice: 39 }, now);
  assert.equal(preserved.compareAtPrice, 50);
  assert.equal(preserved.priceUpdatedAt, now);

  const increased = resolvePublicPriceUpdate({
    publicPrice: 39,
    compareAtPrice: 45,
    priceUpdatedAt: new Date("2026-10-10T12:00:00.000Z"),
  }, { publicPrice: 42 }, now);
  assert.equal(increased.compareAtPrice, 45);
  assert.equal(increased.priceUpdatedAt, null);

  const belowFallback = resolvePublicPriceUpdate({
    publicPrice: null,
    compareAtPrice: null,
    priceUpdatedAt: null,
  }, { publicPrice: 39, compareAtPrice: 45 }, now);
  assert.equal(belowFallback.priceUpdatedAt, now);
});
