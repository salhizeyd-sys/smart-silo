import type { Reading } from "@workspace/db";

export type GrainStatus = "healthy" | "insect_activity" | "mold";
export type VentilationUrgency = "none" | "recommended" | "urgent";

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

export interface TrendInfo {
  temperature_inside_per_hour: number;
  humidity_inside_per_hour: number;
  co2_per_hour: number;
  grain_moisture_per_day: number;
  window_hours: number;
}

export interface ClassificationResult {
  status: GrainStatus;
  probabilities: Probabilities;
  risk_score: number; // 0..100
  reasons: string[];
  trends: TrendInfo;
}

const softmax = (scores: number[]): number[] => {
  const max = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
};

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function round(n: number, d = 2): number {
  const k = Math.pow(10, d);
  return Math.round(n * k) / k;
}

/** Magnus formula approximation of dew point (°C). */
function dewPoint(tC: number, rh: number): number {
  const a = 17.625;
  const b = 243.04;
  const rhSafe = Math.max(1, Math.min(100, rh));
  const alpha = Math.log(rhSafe / 100) + (a * tC) / (b + tC);
  return (b * alpha) / (a - alpha);
}

/** Linear regression slope on equally-spaced indices. Returns slope per step. */
function slopePerStep(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  let sumX = 0,
    sumY = 0,
    sumXY = 0,
    sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i]!;
    sumXY += i * values[i]!;
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  return denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
}

/** Compute trends in *per hour* units from a chronologically-ordered history. */
export function computeTrends(history: Reading[]): TrendInfo {
  if (history.length < 2) {
    return {
      temperature_inside_per_hour: 0,
      humidity_inside_per_hour: 0,
      co2_per_hour: 0,
      grain_moisture_per_day: 0,
      window_hours: 0,
    };
  }
  const sorted = [...history].sort(
    (a, b) => a.timestamp.getTime() - b.timestamp.getTime(),
  );
  const first = sorted[0]!.timestamp.getTime();
  const last = sorted[sorted.length - 1]!.timestamp.getTime();
  const totalHours = Math.max(0.001, (last - first) / 3600000);
  const stepHours = totalHours / (sorted.length - 1);

  const tIn = sorted.map((r) => r.temperatureInside);
  const hIn = sorted.map((r) => r.humidityInside);
  const co2 = sorted.map((r) => r.co2);
  const gm = sorted.map((r) => r.grainMoisture);

  const perHour = (vals: number[]) =>
    stepHours > 0 ? slopePerStep(vals) / stepHours : 0;

  return {
    temperature_inside_per_hour: round(perHour(tIn), 3),
    humidity_inside_per_hour: round(perHour(hIn), 3),
    co2_per_hour: round(perHour(co2), 3),
    grain_moisture_per_day: round(perHour(gm) * 24, 3),
    window_hours: round(totalHours, 2),
  };
}

/**
 * Coupled, trend-aware classifier.
 *
 * - Couples temperature + humidity through dew-point and a thermo-hygrometric
 *   index, because at the same %RH a hotter atmosphere holds far more
 *   moisture, raising mold risk.
 * - Uses CO2 *trend* (per-hour slope) as a strong signal for insect/microbial
 *   respiration — a steadily rising CO2 is more meaningful than a noisy spike.
 * - Treats grain_moisture as the primary driver of mold risk: above 14% wb
 *   the risk grows non-linearly, and a positive moisture trend amplifies it.
 * - Returns a unified 0-100 Risk Score and Arabic reasons for each decision.
 */
export function classify(
  s: SensorSnapshot,
  history: Reading[] = [],
): ClassificationResult {
  const trends = computeTrends(history);

  const dp = dewPoint(s.temperatureInside, s.humidityInside);
  const grainAirMargin = s.temperatureInside - dp; // smaller = closer to condensation
  const thi = s.temperatureInside + 0.36 * dp + 41.2; // simple thermo-hygrometric index

  const reasons: string[] = [];

  // ----------------- MOLD score -----------------
  // Grain moisture dominates (non-linear above 13.5).
  let moldScore = 0;
  const gmExcess = Math.max(0, s.grainMoisture - 13.5);
  moldScore += Math.pow(gmExcess, 1.6) * 0.9;
  if (s.grainMoisture >= 14) {
    reasons.push(
      `رطوبة الحبوب ${s.grainMoisture.toFixed(1)}% تجاوزت الحدّ الآمن (14%) — الخطر الرئيسي للعفن.`,
    );
  } else if (s.grainMoisture >= 13) {
    reasons.push(
      `رطوبة الحبوب ${s.grainMoisture.toFixed(1)}% قريبة من الحد الحرج، يجب المراقبة.`,
    );
  }

  // High humidity AND warm temperature inside (coupled)
  const muggy = Math.max(0, s.humidityInside - 65) * Math.max(0, s.temperatureInside - 20);
  moldScore += muggy * 0.012;
  if (s.humidityInside >= 70 && s.temperatureInside >= 22) {
    reasons.push(
      `الجو داخل الصومعة دافئ ورطب (${s.temperatureInside.toFixed(1)}°م، ${s.humidityInside.toFixed(0)}%) — بيئة مثالية لنمو الفطريات.`,
    );
  }

  // Dew point margin: condensation risk
  if (grainAirMargin <= 3) {
    moldScore += (3 - grainAirMargin) * 1.2;
    reasons.push(
      `الفارق بين الحرارة ونقطة الندى صغير (${grainAirMargin.toFixed(1)}°م) — احتمال تكاثف الماء على سطح الحبوب.`,
    );
  }

  // Rising grain moisture trend
  if (trends.grain_moisture_per_day > 0.15) {
    moldScore += trends.grain_moisture_per_day * 6;
    reasons.push(
      `رطوبة الحبوب ترتفع بمعدل ${trends.grain_moisture_per_day.toFixed(2)}% يومياً — اتجاه خطر يجب وقفه.`,
    );
  }

  // ----------------- INSECT score -----------------
  let insectScore = 0;
  // CO2 trend is the strongest signal of insect/microbial respiration
  if (trends.co2_per_hour > 5) {
    insectScore += trends.co2_per_hour * 0.8;
    reasons.push(
      `تركيز CO₂ يرتفع بمعدل ${trends.co2_per_hour.toFixed(1)} ppm/ساعة — مؤشر قوي على نشاط بيولوجي (تنفّس حشرات أو ميكروبات).`,
    );
  }
  // Absolute CO2
  insectScore += Math.max(0, s.co2 - 600) * 0.005;
  if (s.co2 >= 800) {
    reasons.push(
      `تركيز CO₂ مرتفع (${s.co2.toFixed(0)} ppm) — يفوق المعدل الطبيعي للتخزين.`,
    );
  }
  // Warm temperature accelerates insect metabolism
  insectScore += Math.max(0, s.temperatureInside - 25) * 0.35;
  if (s.temperatureInside >= 27) {
    reasons.push(
      `حرارة الصومعة ${s.temperatureInside.toFixed(1)}°م تسرّع نشاط الحشرات.`,
    );
  }
  // Coupling: warm + rising CO2 = insect, not mold
  if (s.temperatureInside >= 25 && trends.co2_per_hour > 3 && s.humidityInside < 65) {
    insectScore += 1.0;
  }

  // ----------------- HEALTHY score -----------------
  let healthyScore = 1.5;
  healthyScore -= Math.max(0, s.grainMoisture - 12) * 0.35;
  healthyScore -= Math.max(0, s.co2 - 500) * 0.0015;
  healthyScore -= Math.max(0, s.temperatureInside - 22) * 0.06;
  healthyScore -= Math.max(0, s.humidityInside - 55) * 0.02;
  healthyScore -= Math.max(0, trends.co2_per_hour) * 0.05;
  healthyScore -= Math.max(0, trends.humidity_inside_per_hour) * 0.2;

  const [pHealthy, pInsect, pMold] = softmax([healthyScore, insectScore, moldScore]);

  let status: GrainStatus = "healthy";
  if (pMold >= pInsect && pMold >= pHealthy) status = "mold";
  else if (pInsect >= pHealthy) status = "insect_activity";

  // ----------------- Unified Risk Score (0-100) -----------------
  // Weighted contribution: mold > insect activity. Plus standalone signals.
  let risk = 0;
  risk += pMold * 70;
  risk += pInsect * 45;
  risk += clamp(gmExcess, 0, 4) * 6;
  risk += clamp(trends.co2_per_hour, 0, 50) * 0.4;
  risk += clamp(trends.grain_moisture_per_day, 0, 1) * 12;
  risk += Math.max(0, 4 - grainAirMargin) * 2.5;
  risk += Math.max(0, thi - 75) * 0.4;
  const risk_score = round(clamp(risk, 0, 100), 1);

  if (status === "healthy" && reasons.length === 0) {
    reasons.push(
      "جميع المؤشرات داخل النطاق الآمن، الحبوب في حالة سليمة.",
    );
  }

  return {
    status,
    probabilities: {
      healthy: round(pHealthy, 4),
      insect_activity: round(pInsect, 4),
      mold: round(pMold, 4),
    },
    risk_score,
    reasons,
    trends,
  };
}

export interface VentilationResult {
  recommended: boolean;
  urgency: VentilationUrgency;
  reason_ar: string;
  linked_status: GrainStatus;
  temperature_inside: number;
  temperature_outside: number;
  humidity_inside: number;
  humidity_outside: number;
}

/**
 * Ventilation logic now reads the classification result directly:
 * - If status is mold/insect with high risk, ventilation is "urgent" — even if
 *   outside conditions are imperfect, partial ventilation helps remove CO2.
 * - If status is healthy but outside air is colder/drier, "recommended" as
 *   preventative measure.
 * - Otherwise "none".
 */
export function ventilationDecision(
  s: SensorSnapshot,
  classification: ClassificationResult,
): VentilationResult {
  const tempLower = s.temperatureOutside < s.temperatureInside;
  const humidLower = s.humidityOutside < s.humidityInside;
  const dpInside = dewPoint(s.temperatureInside, s.humidityInside);
  const dpOutside = dewPoint(s.temperatureOutside, s.humidityOutside);
  const dryerOutside = dpOutside < dpInside; // safer comparison than %RH

  let urgency: VentilationUrgency = "none";
  let reason: string;

  if (classification.status !== "healthy" && classification.risk_score >= 55) {
    if (dryerOutside) {
      urgency = "urgent";
      reason = `الحالة "${STATUS_LABEL_AR[classification.status]}" ودرجة الخطر ${classification.risk_score.toFixed(0)}، والهواء الخارجي أجف (${dpOutside.toFixed(1)}°م ندى مقابل ${dpInside.toFixed(1)}°م) — يجب تشغيل التهوية فوراً.`;
    } else {
      urgency = "recommended";
      reason = `الحالة "${STATUS_LABEL_AR[classification.status]}" تستدعي تخفيض CO₂، لكن الهواء الخارجي أكثر رطوبة. تهوية قصيرة لإخراج CO₂ ثم الإغلاق.`;
    }
  } else if (tempLower && dryerOutside) {
    urgency = "recommended";
    reason = `الهواء الخارجي أبرد (${s.temperatureOutside.toFixed(1)}°م) وأجف (نقطة ندى ${dpOutside.toFixed(1)}°م) — فرصة جيدة لتهوية وقائية.`;
  } else if (!tempLower && !dryerOutside) {
    reason = `الهواء الخارجي أحرّ وأكثر رطوبة، التهوية الآن سترفع الرطوبة الداخلية.`;
  } else if (tempLower && !dryerOutside) {
    reason = `الحرارة الخارجية مناسبة لكن نقطة الندى الخارجية أعلى من الداخلية — التهوية ستُدخل رطوبة.`;
  } else {
    reason = `الهواء الخارجي أجف لكنه أحر من داخل الصومعة — يُفضّل الانتظار حتى يبرد.`;
  }

  return {
    recommended: urgency !== "none",
    urgency,
    reason_ar: reason,
    linked_status: classification.status,
    temperature_inside: s.temperatureInside,
    temperature_outside: s.temperatureOutside,
    humidity_inside: s.humidityInside,
    humidity_outside: s.humidityOutside,
  };
}

/** Forecast next `hours` points using a damped linear trend per series. */
export interface ForecastPoint {
  timestamp: string;
  temperature_inside: number;
  humidity_inside: number;
  co2: number;
  grain_moisture: number;
}

export function forecast(
  readings: Reading[],
  hours = 24,
): { points: ForecastPoint[]; predictedStatus: GrainStatus } {
  const points: ForecastPoint[] = [];
  if (readings.length === 0) return { points, predictedStatus: "healthy" };

  const sorted = [...readings].sort(
    (a, b) => a.timestamp.getTime() - b.timestamp.getTime(),
  );

  const fields: Array<keyof Reading> = [
    "temperatureInside",
    "humidityInside",
    "co2",
    "grainMoisture",
  ];

  const trends: Record<string, { slope: number; intercept: number; mean: number }> = {};
  for (const f of fields) {
    const series = sorted.map((r) => r[f] as number);
    const n = series.length;
    let sumX = 0,
      sumY = 0,
      sumXY = 0,
      sumXX = 0;
    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += series[i]!;
      sumXY += i * series[i]!;
      sumXX += i * i;
    }
    const denom = n * sumXX - sumX * sumX;
    const slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / n;
    const mean = sumY / n;
    trends[f as string] = { slope, intercept, mean };
  }

  const last = sorted[sorted.length - 1]!;
  const lastTime = last.timestamp.getTime();
  const baseIndex = sorted.length - 1;

  for (let h = 1; h <= hours; h++) {
    const idx = baseIndex + h;
    const damping = Math.exp(-h / 18);
    const project = (f: keyof Reading) => {
      const t = trends[f as string]!;
      return (t.intercept + t.slope * idx) * damping + t.mean * (1 - damping);
    };
    points.push({
      timestamp: new Date(lastTime + h * 3600 * 1000).toISOString(),
      temperature_inside: round(project("temperatureInside")),
      humidity_inside: round(project("humidityInside")),
      co2: round(project("co2")),
      grain_moisture: round(project("grainMoisture")),
    });
  }

  // Find worst predicted classification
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
      if (cls.risk_score > acc.score) {
        return { score: cls.risk_score, status: cls.status };
      }
      return acc;
    },
    { score: -1, status: "healthy" as GrainStatus },
  );

  return { points, predictedStatus: worst.status };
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
