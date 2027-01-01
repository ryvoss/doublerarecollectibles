import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import request from "supertest";
import type { PrismaClient } from "../../generated/prisma/client";
import { createPublicShowsRouter } from "./publicShows";
import { chicagoDay } from "../../shared/publicShows";

test("calendar restricts publication, selects public fields and permits only read requests", async () => {
  const app = express();
  let calls = 0;
  const today = new Date(chicagoDay(new Date()));
  const db = { showVisit: { findMany: async ({ where, select, orderBy }: any) => {
    calls++;
    assert.equal(where.publicVisible, true);
    assert.deepEqual(Object.keys(select).sort(), [
      "address", "admission", "boothInfo", "endDate", "eventHours", "id", "officialUrl",
      "publicName", "publicNote", "venue", "visitDate",
    ]);
    if (where.id === 9) return [];
    if (where.id === 8) throw new Error("private database error");
    if (!where.id) assert.deepEqual(where.OR, [{ visitDate: { gte: today } }, { endDate: { gte: today } }]);
    assert.deepEqual(orderBy[0], { visitDate: "asc" });
    return [{ id: 3, publicName: "Weekend", visitDate: new Date("2027-01-01"), endDate: today,
      notes: "private", status: "ACTIVE", startingCash: 700, publicNote: "Welcome" }];
  } } } as unknown as PrismaClient;
  app.use("/api/public", createPublicShowsRouter(db, (_req, _res, next) => next()));
  const path = "/api/public/shows";
  const list = await request(app).get(path).expect(200).expect("Cache-Control", "no-store");
  const detail = await request(app).get(path + "/visit-3").expect(200);
  assert.deepEqual(list.body.shows, [detail.body]);
  assert.deepEqual(detail.body, { id: "visit-3", slug: "visit-3", name: "Weekend", start: "2027-01-01",
    end: today.toISOString().slice(0, 10), notes: "Welcome" });
  await request(app).get(path + "/visit-9").expect(404);
  const error = await request(app).get(path + "/visit-8").expect(503);
  assert.ok(!error.text.includes("private"));
  await request(app).post(path).expect(405);
  await request(app).get(path + "/visit-3/private").expect(404);
  assert.equal(calls, 4);
});
