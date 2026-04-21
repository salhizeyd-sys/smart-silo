import { db, readingsTable, alertsTable } from "@workspace/db";

function classify(s: {
  temperatureInside: number;
  humidityInside: number;
  co2: number;
  grainMoisture: number;
}): "healthy" | "insect_activity" | "mold" {
  if (s.grainMoisture > 14 || s.humidityInside > 72) return "mold";
  if (s.co2 > 750 && s.temperatureInside > 26) return "insect_activity";
  return "healthy";
}

async function main() {
  const existing = await db.select().from(readingsTable).limit(1);
  if (existing.length > 0) {
    console.log("Readings already exist, skipping seed.");
    return;
  }

  const now = Date.now();
  const rows: Array<typeof readingsTable.$inferInsert> = [];
  // Generate 72 hours of hourly readings.
  // Hours 0-50: healthy. Hours 50-62: rising CO2 (insect activity). Hours 62-72: rising humidity (mold).
  for (let h = 71; h >= 0; h--) {
    const ts = new Date(now - h * 3600 * 1000);
    const stage = 71 - h;
    let tIn = 23 + Math.sin(stage / 6) * 1.5;
    let hIn = 55 + Math.cos(stage / 5) * 4;
    let co2 = 500 + Math.sin(stage / 4) * 30;
    let gm = 11.5 + Math.cos(stage / 7) * 0.4;
    if (stage >= 50 && stage < 62) {
      // Insect activity ramp
      const k = (stage - 50) / 12;
      co2 += 250 * k;
      tIn += 2 * k;
    }
    if (stage >= 62) {
      // Mold ramp
      const k = (stage - 62) / 10;
      hIn += 18 * k;
      gm += 3.5 * k;
      co2 += 150 * k;
    }
    const tOut = 18 + Math.sin(stage / 4) * 4;
    const hOut = 45 + Math.cos(stage / 5) * 8;
    const snap = {
      temperatureInside: round(tIn),
      humidityInside: round(hIn),
      co2: round(co2),
      grainMoisture: round(gm),
    };
    rows.push({
      timestamp: ts,
      temperatureInside: snap.temperatureInside,
      humidityInside: snap.humidityInside,
      co2: snap.co2,
      grainMoisture: snap.grainMoisture,
      temperatureOutside: round(tOut),
      humidityOutside: round(hOut),
      status: classify(snap),
    });
  }

  await db.insert(readingsTable).values(rows);

  await db.insert(alertsTable).values([
    {
      severity: "warning",
      status: "insect_activity",
      titleAr: "تنبيه: نشاط حشري محتمل",
      messageAr:
        "ارتفاع تدريجي في تركيز ثاني أكسيد الكربون ودرجة الحرارة الداخلية، يُنصح بالفحص الميداني للصومعة.",
    },
    {
      severity: "critical",
      status: "mold",
      titleAr: "تنبيه: احتمال حدوث عفن",
      messageAr:
        "ارتفعت رطوبة الحبوب والرطوبة الداخلية بشكل ملحوظ مع زيادة CO2، يجب تشغيل التهوية فوراً.",
    },
  ]);

  console.log(`Seeded ${rows.length} readings and 2 alerts.`);
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
