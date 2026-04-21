import { Router, type IRouter } from "express";
import { db, alertsTable } from "@workspace/db";
import { desc } from "drizzle-orm";
import { ListAlertsQueryParams } from "@workspace/api-zod";
import { serializeAlert } from "../lib/serialize";

const router: IRouter = Router();

export async function getRecentAlerts(limit: number) {
  const rows = await db
    .select()
    .from(alertsTable)
    .orderBy(desc(alertsTable.createdAt))
    .limit(limit);
  return rows.map(serializeAlert);
}

router.get("/alerts", async (req, res) => {
  const parsed = ListAlertsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query", details: parsed.error.issues });
    return;
  }
  const limit = parsed.data.limit ?? 50;
  res.json(await getRecentAlerts(limit));
});

export default router;
