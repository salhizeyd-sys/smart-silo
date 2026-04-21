import { Router, type IRouter } from "express";
import { db, readingsTable } from "@workspace/db";
import { desc } from "drizzle-orm";
import { forecast, riskMessageAr } from "../lib/ml";

const router: IRouter = Router();

router.get("/predict", async (_req, res) => {
  const recent = await db
    .select()
    .from(readingsTable)
    .orderBy(desc(readingsTable.timestamp))
    .limit(96);
  const { points, predictedStatus } = forecast(recent, 24);
  res.json({
    generated_at: new Date().toISOString(),
    horizon_hours: 24,
    points,
    predicted_status: predictedStatus,
    risk_message_ar: riskMessageAr(predictedStatus),
  });
});

export default router;
