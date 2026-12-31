import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import request from "supertest";
import { createStorefrontContentRouter } from "./storefrontContent";
import type { StorefrontRepository } from "../services/storefrontContent";
import { type StorefrontContent } from "../../shared/storefrontContent";
import { safeErrorHandler } from "../security/errorHandler";

const fixture: StorefrontContent = {
  categories: [{ id: 1, name: "Boxes", slug: "boxes", visible: true, sortOrder: 0, productIds: [1, 999] }],
  news: [
    { id: 1, title: "Published", slug: "published", summary: "Summary", body: "Plain body", published: true, publishAt: "2026-01-01T00:00:00Z", imageUrl: null },
    { id: 2, title: "Private draft", slug: "private-draft", summary: "Secret", body: "Secret body", published: false, publishAt: "2026-01-01T00:00:00Z", imageUrl: null },
    { id: 3, title: "Future", slug: "future", summary: "Future", body: "Not yet", published: true, publishAt: "2099-01-01T00:00:00Z", imageUrl: null },
  ],
  announcements: [{ id: 1, title: "Read the news", summary: "News summary", type: "NEWS", imageUrl: null, published: true, sortOrder: 0, startsAt: null, endsAt: null, destination: "NEWS", destinationSlug: "published" }],
};
function setup(content = fixture) {
  const writes: unknown[] = [];
  const repository: StorefrontRepository = {
    read: async () => content,
    save: async (...args) => { writes.push(args); }, remove: async (...args) => { writes.push(args); },
  };
  const app = express(); app.use(express.json());
  app.use("/content", createStorefrontContentRouter(repository));
  app.use(safeErrorHandler);
  return { app, writes, repository };
}

test("actual content handlers validate creates, assignment changes, updates, and deletions", async () => {
  const { app, writes } = setup();
  const category = { name: "Booster Boxes", slug: "booster-boxes", visible: false, sortOrder: 2, productIds: [1, 1] };
  await request(app).post("/content/categories").send(category).expect(201);
  assert.deepEqual(writes[0], ["categories", null, { ...category, productIds: [1] }]);
  await request(app).put("/content/categories/1").send({ ...category, productIds: [] }).expect(200);
  assert.deepEqual(writes[1], ["categories", 1, { ...category, productIds: [] }]);
  await request(app).delete("/content/categories/1").expect(200);
  assert.deepEqual(writes[2], ["categories", 1]);
  await request(app).post("/content/categories").send({ ...category, quantityReceived: 99 }).expect(400);
  await request(app).put("/content/categories/not-an-id").send(category).expect(404);
  await request(app).post("/content/unknown").send(category).expect(404);
  assert.equal(writes.length, 3);
});

test("duplicate slugs and missing records produce controlled errors", async () => {
  const { app, repository } = setup();
  const category = { name: "Boxes", slug: "boxes", visible: true, sortOrder: 0, productIds: [] };
  repository.save = async () => { throw Object.assign(new Error("private database details"), { code: "P2002" }); };
  const conflict = await request(app).post("/content/categories").send(category).expect(409);
  assert.doesNotMatch(JSON.stringify(conflict.body), /database/);
  repository.remove = async () => { throw Object.assign(new Error("private database details"), { code: "P2025" }); };
  await request(app).delete("/content/news/1").expect(404);
});
