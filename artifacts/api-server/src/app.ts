import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

if (process.env.SERVE_UI === "true") {
  const uiDir =
    process.env.UI_DIR ??
    path.resolve(__dirname, "../../../smart-silo/dist/public");
  app.use(express.static(uiDir));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(uiDir, "index.html"));
  });
  logger.info({ uiDir }, "Serving Smart Silo UI");
}

export default app;
