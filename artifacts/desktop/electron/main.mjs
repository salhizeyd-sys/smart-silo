import { app, BrowserWindow, shell } from "electron";
import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const API_PORT = process.env.API_PORT ?? process.env.PORT ?? "3847";

let apiProcess = null;
let mainWindow = null;

function resolvePaths() {
  const packaged = app.isPackaged;
  if (packaged) {
    const base = process.resourcesPath;
    return {
      apiEntry: path.join(base, "api-server/dist/index.mjs"),
      uiDir: path.join(base, "smart-silo/dist/public"),
      apiCwd: path.join(base, "api-server/dist"),
    };
  }
  return {
    apiEntry: path.join(REPO_ROOT, "artifacts/api-server/dist/index.mjs"),
    uiDir: path.join(REPO_ROOT, "artifacts/smart-silo/dist/public"),
    apiCwd: path.join(REPO_ROOT, "artifacts/api-server"),
  };
}

function loadEnv() {
  const candidates = [
    path.join(REPO_ROOT, ".env"),
    path.join(REPO_ROOT, ".env.local"),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }
  }
}

function waitForHealth(maxMs = 60000) {
  const url = `http://127.0.0.1:${API_PORT}/api/healthz`;
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await fetch(url);
        if (res.ok) {
          resolve();
          return;
        }
      } catch {
        /* retry */
      }
      if (Date.now() - start > maxMs) {
        reject(new Error(`API did not become healthy at ${url}`));
        return;
      }
      setTimeout(tick, 400);
    };
    tick();
  });
}

async function startApiServer() {
  const { apiEntry: entry, uiDir, apiCwd } = resolvePaths();
  if (!fs.existsSync(entry)) {
    throw new Error(
      `API not built. Run: pnpm run build:desktop\nMissing: ${entry}`,
    );
  }

  const env = {
    ...process.env,
    PORT: String(API_PORT),
    NODE_ENV: "production",
    SERVE_UI: "true",
    UI_DIR: uiDir,
  };

  if (!env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env and add your Supabase connection string.",
    );
  }

  apiProcess = spawn(
    process.execPath,
    ["--enable-source-maps", entry],
    {
      env,
      cwd: apiCwd,
      stdio: "inherit",
      windowsHide: true,
    },
  );

  apiProcess.on("exit", (code) => {
    if (code !== 0 && code !== null) {
      console.error(`API process exited with code ${code}`);
    }
  });

  await waitForHealth();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: "الصومعة الذكية",
    webPreferences: {
      preload: path.join(__dirname, "preload.mjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUi = process.env.DESKTOP_DEV_UI;
  const url = devUi
    ? devUi
    : `http://127.0.0.1:${API_PORT}/`;

  void mainWindow.loadURL(url);

  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    void shell.openExternal(target);
    return { action: "deny" };
  });
}

function stopApi() {
  if (apiProcess && !apiProcess.killed) {
    apiProcess.kill();
  }
  apiProcess = null;
}

app.whenReady().then(async () => {
  loadEnv();
  const devUi = process.env.DESKTOP_DEV_UI;
  try {
    if (devUi) {
      await waitForHealth();
    } else {
      await startApiServer();
    }
    createWindow();
  } catch (err) {
    console.error(err);
    app.exit(1);
  }
});

app.on("window-all-closed", () => {
  stopApi();
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  stopApi();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
