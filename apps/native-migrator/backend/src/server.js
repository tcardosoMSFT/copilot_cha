/**
 * Backend daemon for ADO to GitHub migration app
 * 
 * Provides REST and WebSocket APIs for migration workflows
 */

import Fastify from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { migrationRoutes } from "./routes/migrations.js";
import { assessmentRoutes } from "./routes/assessments.js";
import { statusRoutes } from "./routes/status.js";

const PORT = process.env.PORT || 3456;
const HOST = process.env.HOST || "127.0.0.1";

async function start() {
  const fastify = Fastify({
    logger: {
      level: process.env.LOG_LEVEL || "info",
      transport: {
        target: "pino-pretty",
        options: {
          translateTime: "HH:MM:ss Z",
          ignore: "pid,hostname",
        },
      },
    },
  });

  // Register plugins
  await fastify.register(cors, {
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"], // Vite dev server
    credentials: true,
  });

  await fastify.register(websocket);

  // Health check
  fastify.get("/health", async () => {
    return { status: "ok", timestamp: new Date().toISOString() };
  });

  // Register routes
  await fastify.register(migrationRoutes, { prefix: "/api/migrations" });
  await fastify.register(assessmentRoutes, { prefix: "/api/assessments" });
  await fastify.register(statusRoutes, { prefix: "/api/status" });

  // Start server
  try {
    await fastify.listen({ port: PORT, host: HOST });
    fastify.log.info(`🚀 ADO Migration API running at http://${HOST}:${PORT}`);
    fastify.log.info(`📊 Health: http://${HOST}:${PORT}/health`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }

  // Graceful shutdown
  const signals = ["SIGINT", "SIGTERM"];
  signals.forEach((signal) => {
    process.on(signal, async () => {
      fastify.log.info(`Received ${signal}, closing server...`);
      await fastify.close();
      process.exit(0);
    });
  });
}

start();
