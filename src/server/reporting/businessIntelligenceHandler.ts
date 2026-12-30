import type { RequestHandler } from "express";
import { serializeBusinessIntelligence, type BusinessIntelligenceV1 } from "./businessIntelligence";
import { ExportLimit } from "./businessIntelligenceData";

export function createBusinessIntelligenceHandler(generate: () => Promise<BusinessIntelligenceV1>): RequestHandler {
  let running = false;
  return async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    if (req.method !== "GET" || Object.keys(req.query).length || req.headers["transfer-encoding"] ||
        Number(req.headers["content-length"] ?? 0) !== 0) {
      res.status(400).json({ error: "Only the standard export is supported." });
      return;
    }
    if (running) {
      res.status(429).json({ error: "An export is already running. Retry shortly." });
      return;
    }
    running = true;
    try {
      const report = await generate();
      const payload = serializeBusinessIntelligence(report);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(report.metadata.asOf)) throw new Error("Invalid business day");
      res.set({
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="double-rare-business-intelligence-${report.metadata.asOf}.json"`,
        "X-Content-Type-Options": "nosniff",
      }).send(payload);
    } catch (error) {
      // Neither database diagnostics nor user-entered financial text may reach logs or the response.
      if (error instanceof ExportLimit) {
        res.status(413).json({ error: "The report exceeds the supported export size." });
      } else {
        res.status(500).json({ error: "Export failed. Check Accounting and inventory records, then retry." });
      }
    } finally {
      running = false;
    }
  };
}
