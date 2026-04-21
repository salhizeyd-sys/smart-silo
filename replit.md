# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/scripts run seed-silo` — seed sample silo readings + alerts

## Smart Grain Silo Monitoring (الصومعة الذكية)

Arabic-language IoT + ML platform that ingests sensor data from ESP32 devices,
classifies grain status (healthy / insect_activity / mold) using a rule-based
softmax classifier, forecasts the next 24h with a damped linear-trend model,
and recommends ventilation based on inside-vs-outside air comparisons.

- Frontend: `artifacts/smart-silo` (React + Vite, RTL, Cairo font)
- Backend: `artifacts/api-server` with routes under `/api`
  - `POST /api/data`, `GET /api/data`, `GET /api/status`, `GET /api/predict`,
    `GET /api/ventilation`, `GET /api/alerts`, `GET /api/dashboard/summary`
- ML logic: `artifacts/api-server/src/lib/ml.ts`
- DB tables: `readings`, `alerts` (in `lib/db/src/schema/silo.ts`)

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
