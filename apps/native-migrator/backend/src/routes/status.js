/**
 * Status and utilities API routes
 */

import { checkPrerequisites } from "@ado-migrator/migration-core";
import { jobStore } from "../services/job-store.js";

/**
 * @param {import('fastify').FastifyInstance} fastify
 */
export async function statusRoutes(fastify) {
  
  // Get all jobs
  fastify.get("/jobs", async (request, reply) => {
    const jobs = jobStore.getAllJobs();
    return { jobs, count: jobs.length };
  });

  // Get job by ID
  fastify.get("/jobs/:jobId", async (request, reply) => {
    const { jobId } = request.params;
    const job = jobStore.getJob(jobId);

    if (!job) {
      return reply.code(404).send({ error: "Job not found" });
    }

    return job;
  });

  // Check CLI prerequisites
  fastify.get("/prerequisites", async (request, reply) => {
    const results = await checkPrerequisites();
    return {
      ...results,
      ready: results.ghInstalled && results.ado2ghInstalled,
    };
  });

  // WebSocket for real-time job updates
  fastify.get("/ws", { websocket: true }, (connection, req) => {
    fastify.log.info("WebSocket client connected");

    // Send current jobs on connect
    connection.socket.send(JSON.stringify({
      type: "init",
      jobs: jobStore.getAllJobs(),
    }));

    // Listen for job updates
    const handleUpdate = (jobId, job) => {
      connection.socket.send(JSON.stringify({
        type: "job-update",
        jobId,
        job,
      }));
    };

    jobStore.on("update", handleUpdate);

    connection.socket.on("message", (message) => {
      // Handle client messages if needed
      fastify.log.info(`WebSocket message: ${message}`);
    });

    connection.socket.on("close", () => {
      jobStore.off("update", handleUpdate);
      fastify.log.info("WebSocket client disconnected");
    });
  });
}
