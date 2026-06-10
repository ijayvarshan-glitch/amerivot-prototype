import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import bharatvoteRouter from "./bharatvote.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(bharatvoteRouter);

export default router;
