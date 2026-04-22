import type { Reading } from "@workspace/db";

export type GrainStatus = "healthy" | "insect_activity" | "mold";

export const STATUS_LABEL_AR: Record<GrainStatus, string> = {
  healthy: "سليمة",
  insect_activity: "نشاط حشري",
  mold: "احتمال عفن",
};

export interface SensorSnapshot {
  temperatureInside: number;
  humidityInside: number;
  co2: number;
  grainMoisture: number;
  temperatureOutside: number;
  humidityOutside: number;
}

export interface Probabilities {
  healthy: number;
  insect_activity: number;
  mold: number;
}

const softmax = (scores: number[]): number[] => {
  const max = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
};

/**
 * Rule-based classifier with probabilistic outputs.
 *
 * - mold risk rises with grain_moisture, humidity_inside and CO2.
 * - insect activity rises with CO2 and temperature_inside.
 * - healthy stays high otherwise.
 */
export function classify(s: SensorSnapshot): {
  status: GrainStatus;
  probabilities: Probabilities;
} {
  const moldScore =
    Math.max(0, s.grainMoisture - 13) * 0.9 +
    Math.max(0, s.humidityInside - 65) * 0.05 +
    Math.max(0, s.co2 - 700) * 0.002;

  const insectScore =
    Math.max(0, s.co2 - 600) * 0.004 +
    Math.max(0, s.temperatureInside - 25) * 0.25 +
    Math.max(0, s.humidityInside - 55) * 0.02;

  const healthyScore =
    1.2 -
    Math.max(0, s.grainMoisture - 12) * 0.3 -
    Math.max(0, s.co2 - 500) * 0.001 -
    Math.max(0, s.temperatureInside - 22) * 0.05;

  const [pHealthy, pInsect, pMold] = softmax([
    healthyScore,
    insectScore,
    moldScore,
  ]);

  let status: GrainStatus = "healthy";
  if (pMold >= pInsect && pMold >= pHealthy) status = "mold";
  else if (pInsect >= pHealthy) status = "insect_activity";

  return {
    status,
    probabilities: {
      healthy: pHealthy,
      insect_activity: pInsect,
      mold: pMold,
    },
  };
}

export function ventilationDecision(s: SensorSnapshot): {
  recommended: boolean;
  reason_ar: string;
} {
  const tempLower = s.temperatureOutside < s.temperatureInside;
  const humidLower = s.humidityOutside < s.humidityInside;
  if (tempLower && humidLower) {
    return {
      recommended: true,
      reason_ar:
        "الهواء الخارجي أبرد وأقل رطوبة من داخل الصومعة، يُنصح بتشغيل التهوية الآن.",
    };
  }
  if (!tempLower && !humidLower) {
    return {
      recommended: false,
      reason_ar:
        "الهواء الخارجي أحرّ وأكثر رطوبة، التهوية الآن ستزيد الرطوبة الداخلية.",
    };
  }
  if (tempLower) {
    return {
      recommended: false,
      reason_ar:
        "درجة الحرارة الخارجية مناسبة لكن الرطوبة الخارجية مرتفعة، يُفضّل تأجيل التهوية.",
    };
  }
  return {
    recommended: false,
    reason_ar:
      "الرطوبة الخارجية أقل لكن الحرارة الخارجية أعلى من الداخلية، يُفضّل الانتظار.",
  };
}

/** Simple linear regression on a univariate series y over equally-spaced steps. */
function linearTrend(values: number[]): { slope: number; intercept: number } {
  const n = values.length;
  if (n === 0) return { slope: 0, intercept: 0 };
  if (n === 1) return { slope: 0, intercept: values[0]! };
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i]!;
    sumXY += i * values[i]!;
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  const slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return { slope, intercept };
}

export interface ForecastPoint {
  timestamp: string;
  temperature_inside: number;
  humidity_inside: number;
  co2: number;
  grain_moisture: number;
}

/**
 * Forecast next `hours` points (one per hour) using a damped linear trend
 * blended with the recent mean — a robust lightweight alternative to ARIMA
 * for smoothly varying environmental signals.
 */
export function forecast(
  readings: Reading[],
  hours = 24,
): { points: ForecastPoint[]; predictedStatus: GrainStatus } {
  const points: ForecastPoint[] = [];
  if (readings.length === 0) {
    return { points, predictedStatus: "healthy" };
  }

  const sorted = [...readings].sort(
    (a, b) => a.timestamp.getTime() - b.timestamp.getTime(),
  );

  const fields: Array<keyof Reading> = [
    "temperatureInside",
    "humidityInside",
    "co2",
    "grainMoisture",
  ];

  const trends: Record<
    string,
    { slope: number; intercept: number; mean: number }
  > = {};
  for (const f of fields) {
    const series = sorted.map((r) => r[f] as number);
    const { slope, intercept } = linearTrend(series);
    const mean = series.reduce((a, b) => a + b, 0) / series.length;
    trends[f as string] = { slope, intercept, mean };
  }

  const last = sorted[sorted.length - 1]!;
  const lastTime = last.timestamp.getTime();
  const baseIndex = sorted.length - 1;

  for (let h = 1; h <= hours; h++) {
    const idx = baseIndex + h;
    const damping = Math.exp(-h / 18); // trend dampens over the horizon
    const project = (f: keyof Reading) => {
      const t = trends[f as string]!;
      const trendVal = t.intercept + t.slope * idx;
      return trendVal * damping + t.mean * (1 - damping);
    };
    points.push({
      timestamp: new Date(lastTime + h * 3600 * 1000).toISOString(),
      temperature_inside: round(project("temperatureInside")),
      humidity_inside: round(project("humidityInside")),
      co2: round(project("co2")),
      grain_moisture: round(project("grainMoisture")),
    });
  }

  // Use the worst predicted snapshot to estimate predicted status
  const worst = points.reduce(
    (acc, p) => {
      const cls = classify({
        temperatureInside: p.temperature_inside,
        humidityInside: p.humidity_inside,
        co2: p.co2,
        grainMoisture: p.grain_moisture,
        temperatureOutside: last.temperatureOutside,
        humidityOutside: last.humidityOutside,
      });
      const score =
        cls.probabilities.mold * 2 + cls.probabilities.insect_activity;
      return score > acc.score ? { score, status: cls.status } : acc;
    },
    { score: -1, status: "healthy" as GrainStatus },
  );

  return { points, predictedStatus: worst.status };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

export function riskMessageAr(status: GrainStatus): string {
  switch (status) {
    case "mold":
      return "هناك احتمال متزايد لحدوث عفن خلال الـ 24 ساعة القادمة، يُنصح بالتحقق من التهوية وخفض الرطوبة.";
    case "insect_activity":
      return "بدأت مؤشرات النشاط الحشري في الارتفاع، راقب تركيز ثاني أكسيد الكربون عن قرب.";
    default:
      return "الحالة المتوقعة خلال الـ 24 ساعة القادمة سليمة، استمر في المراقبة الدورية.";
  }
}

export function readingToSnapshot(r: Reading): SensorSnapshot {
  return {
    temperatureInside: r.temperatureInside,
    humidityInside: r.humidityInside,
    co2: r.co2,
    grainMoisture: r.grainMoisture,
    temperatureOutside: r.temperatureOutside,
    humidityOutside: r.humidityOutside,
  };
}
