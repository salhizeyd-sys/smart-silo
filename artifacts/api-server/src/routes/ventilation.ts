import { Router, type IRouter } from "express";
import { db, readingsTable } from "@workspace/db";
import { desc } from "drizzle-orm";
import { classify, ventilationDecision, readingToSnapshot } from "../lib/ml";

const router: IRouter = Router();

export async function buildVentilation() {
  const [latest] = await db
    .select()
    .from(readingsTable)
    .orderBy(desc(readingsTable.timestamp))
    .limit(1);
  if (!latest) return null;
  const recent = await db
    .select()
    .from(readingsTable)
    .orderBy(desc(readingsTable.timestamp))
    .limit(48);
  const snap = readingToSnapshot(latest);
  const cls = classify(snap, recent);
  return ventilationDecision(snap, cls);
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
