import { Router, type IRouter } from "express";
import { db, readingsTable, alertsTable } from "@workspace/db";
import { desc, gte, sql } from "drizzle-orm";
import { IngestReadingBody, ListReadingsQueryParams } from "@workspace/api-zod";
import {
  classify,
  ventilationDecision,
  STATUS_LABEL_AR,
  riskMessageAr,
  forecast,
  type SensorSnapshot,
} from "../lib/ml";
import { serializeReading } from "../lib/serialize";

const router: IRouter = Router();

router.post("/data", async (req, res) => {
  const parsed = IngestReadingBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid payload", details: parsed.error.issues });
    return;
  }
  const body = parsed.data;
  const snapshot: SensorSnapshot = {
    temperatureInside: body.temperature_inside,
    humidityInside: body.humidity_inside,
    co2: body.co2,
    grainMoisture: body.grain_moisture,
    temperatureOutside: body.temperature_outside,
    humidityOutside: body.humidity_outside,
  };
  const { status } = classify(snapshot);
  const vent = ventilationDecision(snapshot);
  const ts = body.timestamp ? new Date(body.timestamp) : new Date();

  const [inserted] = await db
    .insert(readingsTable)
    .values({
      timestamp: ts,
      temperatureInside: snapshot.temperatureInside,
      humidityInside: snapshot.humidityInside,
      co2: snapshot.co2,
      grainMoisture: snapshot.grainMoisture,
      temperatureOutside: snapshot.temperatureOutside,
      humidityOutside: snapshot.humidityOutside,
      status,
    })
    .returning();

  // If status is non-healthy, log an alert (debounced: skip if last alert <10 min same status)
  if (status !== "healthy") {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
    const recent = await db
      .select()
      .from(alertsTable)
      .where(gte(alertsTable.createdAt, tenMinAgo))
      .orderBy(desc(alertsTable.createdAt))
      .limit(1);
    if (recent.length === 0 || recent[0]!.status !== status) {
      const severity = status === "mold" ? "critical" : "warning";
      const titleAr =
        status === "mold" ? "تنبيه: احتمال حدوث عفن" : "تنبيه: نشاط حشري محتمل";
      await db.insert(alertsTable).values({
        severity,
        status,
        titleAr,
        messageAr: riskMessageAr(status),
      });
    }
  }

  // Build a lightweight prediction message
  const recentReadings = await db
    .select()
    .from(readingsTable)
    .orderBy(desc(readingsTable.timestamp))
    .limit(48);
  const { predictedStatus } = forecast(recentReadings, 24);

  res.json({
    stored: true,
    status,
    status_label_ar: STATUS_LABEL_AR[status],
    prediction: riskMessageAr(predictedStatus),
    ventilation_recommended: vent.recommended,
    reading: inserted ? serializeReading(inserted) : null,
  });
});

router.get("/data", async (req, res) => {
  const parsed = ListReadingsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query", details: parsed.error.issues });
    return;
  }
  const limit = parsed.data.limit ?? 200;
  const hours = parsed.data.hours;

  const baseQuery = db.select().from(readingsTable);
  const filtered = hours
    ? baseQuery.where(
        gte(readingsTable.timestamp, new Date(Date.now() - hours * 3600 * 1000)),
      )
    : baseQuery;

  const rows = await filtered.orderBy(desc(readingsTable.timestamp)).limit(limit);
  // Return ascending so charts naturally render left -> right (oldest -> newest)
  const ascending = rows.slice().reverse();
  res.json(ascending.map(serializeReading));
});

// Lightweight count helpers used by the dashboard summary route.
export async function getCounts() {
  const [r] = await db.select({ c: sql<number>`count(*)::int` }).from(readingsTable);
  const [a] = await db.select({ c: sql<number>`count(*)::int` }).from(alertsTable);
  const statusCounts = await db
    .select({
      status: readingsTable.status,
      c: sql<number>`count(*)::int`,
    })
    .from(readingsTable)
    .groupBy(readingsTable.status);
  const map: Record<string, number> = {};
  for (const row of statusCounts) map[row.status] = row.c;
  return {
    readings_count: r?.c ?? 0,
    alerts_count: a?.c ?? 0,
    healthy_count: map["healthy"] ?? 0,
    insect_count: map["insect_activity"] ?? 0,
    mold_count: map["mold"] ?? 0,
  };
}

export default router;
