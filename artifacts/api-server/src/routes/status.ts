import { Router, type IRouter } from "express";
import { db, readingsTable } from "@workspace/db";
import { desc } from "drizzle-orm";
import {
  classify,
  ventilationDecision,
  STATUS_LABEL_AR,
  forecast,
  riskMessageAr,
  readingToSnapshot,
} from "../lib/ml";
import { serializeReading } from "../lib/serialize";

const router: IRouter = Router();

export async function buildStatus() {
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
  const vent = ventilationDecision(snap, cls);
  const { predictedStatus } = forecast(recent, 24);

  return {
    status: cls.status,
    status_label_ar: STATUS_LABEL_AR[cls.status],
    probabilities: cls.probabilities,
    reading: serializeReading(latest),
    ventilation_recommended: vent.recommended,
    prediction_message: riskMessageAr(predictedStatus),
    risk_score: cls.risk_score,
    reasons: cls.reasons,
    trends: cls.trends,
  };
}

router.get("/status", async (_req, res) => {
  const result = await buildStatus();
  if (!result) {
    res.status(404).json({ error: "No readings yet" });
    return;
  }
  res.json(result);
});

export default router;
