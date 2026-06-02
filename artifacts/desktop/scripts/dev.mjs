/**
 * Development: API + Vite UI + Electron window (hot reload on UI).
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

const isWin = process.platform === "win32";
const pnpm = isWin ? "pnpm.cmd" : "pnpm";

const child = spawn(
  pnpm,
  [
    "exec",
    "concurrently",
    "-k",
    "-n",
    "api,ui,electron",
    "-c",
    "blue,green,magenta",
    `"${pnpm}" --filter @workspace/api-server run dev`,
    `"${pnpm}" --filter @workspace/smart-silo run dev`,
    "wait-on http://127.0.0.1:3847/api/healthz http://127.0.0.1:5173 && cross-env DESKTOP_DEV_UI=http://127.0.0.1:5173 electron ./electron/main.mjs",
  ],
  {
    cwd: path.join(REPO_ROOT, "artifacts/desktop"),
    env: { ...process.env },
    stdio: "inherit",
    shell: true,
  },
);

child.on("exit", (code) => process.exit(code ?? 0));
