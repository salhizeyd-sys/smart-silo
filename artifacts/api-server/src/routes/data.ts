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
  const expectedKey = process.env.ESP32_API_KEY;
  if (expectedKey) {
    const provided =
      req.header("x-api-key") ?? req.header("authorization")?.replace(/^Bearer\s+/i, "");
    if (provided !== expectedKey) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
  }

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

  // Pull recent history first to give the classifier trend context.
  const recentReadings = await db
    .select()
    .from(readingsTable)
    .orderBy(desc(readingsTable.timestamp))
    .limit(48);

  const cls = classify(snapshot, recentReadings);
  const vent = ventilationDecision(snapshot, cls);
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
      status: cls.status,
    })
    .returning();

  // Debounced alert: only insert if the last alert (within 10 min) was a
  // different status, OR the risk has crossed into a higher severity tier.
  if (cls.status !== "healthy") {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
    const recent = await db
      .select()
      .from(alertsTable)
      .where(gte(alertsTable.createdAt, tenMinAgo))
      .orderBy(desc(alertsTable.createdAt))
      .limit(1);
    if (recent.length === 0 || recent[0]!.status !== cls.status) {
      const severity =
        cls.status === "mold" || cls.risk_score >= 75 ? "critical" : "warning";
      const titleAr =
        cls.status === "mold"
          ? "تنبيه: احتمال حدوث عفن"
          : "تنبيه: نشاط حشري محتمل";
      const messageAr = `${riskMessageAr(cls.status)} (درجة الخطر: ${cls.risk_score.toFixed(0)}/100)`;
      await db.insert(alertsTable).values({
        severity,
        status: cls.status,
        titleAr,
        messageAr,
      });
    }
  }

  const { predictedStatus } = forecast(
    [...recentReadings, inserted!].filter(Boolean),
    24,
  );

  res.json({
    stored: true,
    status: cls.status,
    status_label_ar: STATUS_LABEL_AR[cls.status],
    prediction: riskMessageAr(predictedStatus),
    ventilation_recommended: vent.recommended,
    ventilation_urgency: vent.urgency,
    risk_score: cls.risk_score,
    reasons: cls.reasons,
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
  const ascending = rows.slice().reverse();
  res.json(ascending.map(serializeReading));
});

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
