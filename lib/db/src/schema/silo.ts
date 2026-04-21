import {
  pgTable,
  serial,
  timestamp,
  doublePrecision,
  text,
} from "drizzle-orm/pg-core";

export const readingsTable = pgTable("readings", {
  id: serial("id").primaryKey(),
  timestamp: timestamp("timestamp", { withTimezone: true }).notNull().defaultNow(),
  temperatureInside: doublePrecision("temperature_inside").notNull(),
  humidityInside: doublePrecision("humidity_inside").notNull(),
  co2: doublePrecision("co2").notNull(),
  grainMoisture: doublePrecision("grain_moisture").notNull(),
  temperatureOutside: doublePrecision("temperature_outside").notNull(),
  humidityOutside: doublePrecision("humidity_outside").notNull(),
  status: text("status").notNull(),
});

export type Reading = typeof readingsTable.$inferSelect;
export type InsertReading = typeof readingsTable.$inferInsert;

export const alertsTable = pgTable("alerts", {
  id: serial("id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  severity: text("severity").notNull(),
  status: text("status").notNull(),
  titleAr: text("title_ar").notNull(),
  messageAr: text("message_ar").notNull(),
});

export type Alert = typeof alertsTable.$inferSelect;
export type InsertAlert = typeof alertsTable.$inferInsert;
