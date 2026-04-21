import { Router, type IRouter } from "express";
import healthRouter from "./health";
import dataRouter from "./data";
import statusRouter from "./status";
import predictRouter from "./predict";
import ventilationRouter from "./ventilation";
import alertsRouter from "./alerts";
import dashboardRouter from "./dashboard";

const router: IRouter = Router();

router.use(healthRouter);
router.use(dataRouter);
router.use(statusRouter);
router.use(predictRouter);
router.use(ventilationRouter);
router.use(alertsRouter);
router.use(dashboardRouter);

export default router;
