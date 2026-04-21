import { Router, type IRouter } from "express";
import { db, readingsTable } from "@workspace/db";
import { desc } from "drizzle-orm";
import { ventilationDecision, readingToSnapshot } from "../lib/ml";

const router: IRouter = Router();

export async function buildVentilation() {
  const [latest] = await db
    .select()
    .from(readingsTable)
    .orderBy(desc(readingsTable.timestamp))
    .limit(1);
  if (!latest) return null;
  const snap = readingToSnapshot(latest);
  const v = ventilationDecision(snap);
  return {
    recommended: v.recommended,
    reason_ar: v.reason_ar,
    temperature_inside: snap.temperatureInside,
    temperature_outside: snap.temperatureOutside,
    humidity_inside: snap.humidityInside,
    humidity_outside: snap.humidityOutside,
  };
}

router.get("/ventilation", async (_req, res) => {
  const result = await buildVentilation();
  if (!result) {
    res.status(404).json({ error: "No readings yet" });
    return;
  }
  res.json(result);
});

export default router;
