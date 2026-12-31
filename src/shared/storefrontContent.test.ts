import assert from "node:assert/strict";
import test from "node:test";
import { contentDestinationPath, validateContent, validEditorialImage, validStorefrontSlug, type StorefrontContent, type StorefrontAnnouncement, type StorefrontNewsPost } from "./storefrontContent";

const post: StorefrontNewsPost = { id: 1, title: "At the table", slug: "at-the-table", summary: "Collector news", body: "Plain text.", imageUrl: null, published: true, publishAt: "2026-10-18T12:00:00Z" };
const announcement: StorefrontAnnouncement = { id: 1, title: "Hello collectors", summary: "Read our update", type: "NEWS", imageUrl: null, published: true, sortOrder: 0, startsAt: null, endsAt: null, destination: "NEWS", destinationSlug: post.slug };
const content: StorefrontContent = { news: [post], categories: [
  { id: 1, name: "Boxes", slug: "boxes", visible: true, sortOrder: 2, productIds: [1, 99] },
  { id: 2, name: "Accessories", slug: "accessories", visible: true, sortOrder: 0, productIds: [2] },
  { id: 3, name: "Private", slug: "private", visible: false, sortOrder: 1, productIds: [99] },
], announcements: [announcement] };

test("destinations are controlled routes with URL-encoded slugs", () => {
  assert.equal(contentDestinationPath("RECENT_DROPS", null), "/inventory?view=recent-drops");
  assert.equal(contentDestinationPath("NEWS", "a/b"), "/news/a%2Fb");
  for (const path of [contentDestinationPath("INVENTORY", null), contentDestinationPath("SHOWS", null), contentDestinationPath("BUY_SELL_TRADE", null), contentDestinationPath("CONTACT", null)]) assert.match(path, /^\/[a-z-]+$/);
});

test("content validation rejects unknown fields, unsafe slugs, media, destinations, and schedules", () => {
  const { id: _categoryId, ...category } = content.categories[0]!;
  const { id: _postId, ...news } = post;
  const { id: _announcementId, ...update } = announcement;
  assert.deepEqual([_categoryId, _postId, _announcementId], [1, 1, 1]);
  assert.equal(typeof validateContent("categories", category), "object");
  assert.equal(typeof validateContent("news", news), "object");
  assert.equal(typeof validateContent("announcements", update), "object");
  for (const slug of ["../admin", "Bad slug", "-start", "two--dashes", "javascript:alert(1)", "a/../b"]) assert.equal(validStorefrontSlug(slug), false);
  assert.equal(validStorefrontSlug("booster-boxes-2026"), true);
  for (const image of ["https://tracker.example/a.png", "javascript:alert(1)", "/api/public/product-images/1/../secret.png", "data:image/svg+xml,test"]) assert.equal(validEditorialImage(image), false);
  assert.equal(validEditorialImage("/api/public/product-images/1/abcd-1234.png"), true);
  for (const change of [{ productIds: [0] }, { productIds: [-1] }, { visible: "true" }, { sortOrder: -1 }, { extra: true }, { slug: "bad slug" }]) assert.equal(typeof validateContent("categories", { ...category, ...change }), "string");
  assert.equal(typeof validateContent("news", { ...news, publishAt: "2026-01-01" }), "string");
  for (const change of [{ destination: "javascript:alert(1)" }, { destination: "CATEGORY", destinationSlug: null }, { startsAt: "2026-10-20T00:00:00Z", endsAt: "2026-10-19T00:00:00Z" }, { imageUrl: "https://external.example/a.png" }, { type: "FAKE" }]) assert.equal(typeof validateContent("announcements", { ...update, ...change }), "string");
});

test("category assignments are deduplicated without changing products", () => {
  const { id: _id, ...category } = content.categories[0]!;
  assert.equal(_id, 1);
  const result = validateContent("categories", { ...category, productIds: [1, 1, 2] });
  assert.ok(typeof result !== "string" && "productIds" in result);
  assert.deepEqual(result.productIds, [1, 2]);
});
