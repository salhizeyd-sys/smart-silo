import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

loadEnv({ path: path.join(repoRoot, ".env") });
loadEnv({ path: path.join(repoRoot, ".env.local") });

// استيراد ديناميكي بعد تحميل dotenv
const { default: app } = await import("./app.js");
const { logger } = await import("./lib/logger.js");

const rawPort = process.env["PORT"] ?? "3847";
const port = Number(rawPort);

app.listen(port, (err: Error | null) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }
  logger.info({ port }, "Server listening");
});