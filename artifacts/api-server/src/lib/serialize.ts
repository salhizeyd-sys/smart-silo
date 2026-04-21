import type { Reading, Alert } from "@workspace/db";

export function serializeReading(r: Reading) {
  return {
    id: r.id,
    timestamp: r.timestamp.toISOString(),
    temperature_inside: r.temperatureInside,
    humidity_inside: r.humidityInside,
    co2: r.co2,
    grain_moisture: r.grainMoisture,
    temperature_outside: r.temperatureOutside,
    humidity_outside: r.humidityOutside,
  };
}

export function serializeAlert(a: Alert) {
  return {
    id: a.id,
    created_at: a.createdAt.toISOString(),
    severity: a.severity,
    status: a.status,
    title_ar: a.titleAr,
    message_ar: a.messageAr,
  };
}
