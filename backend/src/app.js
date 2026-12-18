import express from "express";
import healthRoutes from "./routes/health.routes.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";

const app = express();

app.use(express.json());
app.use("/api", healthRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
