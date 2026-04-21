import { Router, type IRouter } from "express";
import { db, readingsTable } from "@workspace/db";
import { desc } from "drizzle-orm";
import { buildStatus } from "./status";
import { buildVentilation } from "./ventilation";
import { getRecentAlerts } from "./alerts";
import { getCounts } from "./data";
import { serializeReading } from "../lib/serialize";

const router: IRouter = Router();

router.get("/dashboard/summary", async (_req, res) => {
  const [latest] = await db
    .select()
    .from(readingsTable)
    .orderBy(desc(readingsTable.timestamp))
    .limit(1);

  const [status, vent, alerts, counts] = await Promise.all([
    buildStatus(),
    buildVentilation(),
    getRecentAlerts(10),
    getCounts(),
  ]);

  res.json({
    latest: latest ? serializeReading(latest) : null,
    status,
    ventilation: vent,
    totals: counts,
    recent_alerts: alerts,
  });
});

export default router;
