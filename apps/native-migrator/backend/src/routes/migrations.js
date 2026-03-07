/**
 * Migration API routes
 */

import {
  createCopilotClient,
  analyzeMigration,
  reviewMigrationScript,
  createGitHubClient,
  getOrgId,
  checkOrgPermissions,
  createMigrationSource,
  startRepositoryMigration,
  getMigrationStatus,
  pollMigrationStatus,
  buildMigrationCommand,
  buildCLIInstructions,
} from "@ado-migrator/migration-core";
import { jobStore } from "../services/job-store.js";

/**
 * @param {import('fastify').FastifyInstance} fastify
 */
export async function migrationRoutes(fastify) {
  
  // Start a new migration
  fastify.post("/", async (request, reply) => {
    const {
      method, // 'cli' or 'graphql'
      adoOrg,
      adoProject,
      adoRepo,
      githubOrg,
      adoPat,
      githubPat,
      runAssessment = false,
    } = request.body;

    // Validation
    if (!method || !adoOrg || !adoProject || !adoRepo || !githubOrg || !adoPat || !githubPat) {
      return reply.code(400).send({
        error: "Missing required fields",
        required: ["method", "adoOrg", "adoProject", "adoRepo", "githubOrg", "adoPat", "githubPat"],
      });
    }

    // Create job
    const jobId = `migration-${Date.now()}`;
    jobStore.createJob(jobId, {
      type: "migration",
      method,
      adoOrg,
      adoProject,
      adoRepo,
      githubOrg,
      runAssessment,
    });

    // Start migration in background
    if (method === "graphql") {
      startGraphQLMigration(jobId, { adoOrg, adoProject, adoRepo, githubOrg, adoPat, githubPat, runAssessment });
    } else {
      startCLIMigration(jobId, { adoOrg, adoProject, adoRepo, githubOrg, adoPat, githubPat, runAssessment });
    }

    return { jobId, status: "started" };
  });

  // Get migration status
  fastify.get("/:jobId", async (request, reply) => {
    const { jobId } = request.params;
    const job = jobStore.getJob(jobId);

    if (!job) {
      return reply.code(404).send({ error: "Job not found" });
    }

    return job;
  });

  // Get all migrations
  fastify.get("/", async (request, reply) => {
    const jobs = jobStore.getAllJobs().filter(j => j.type === "migration");
    return { jobs };
  });
}

/**
 * Execute CLI-based migration
 */
async function startCLIMigration(jobId, params) {
  const { adoOrg, adoRepo, githubOrg, githubPat } = params;

  try {
    jobStore.updateJob(jobId, { stage: "analysis", status: "running" });

    // AI Analysis
    let copilotClient;
    try {
      copilotClient = await createCopilotClient(githubPat);
      
      const analysis = await analyzeMigration(copilotClient, {
        adoOrg,
        githubOrg,
        repo: adoRepo,
      });
      
      jobStore.updateJob(jobId, { analysis });
    } catch (error) {
      jobStore.addLog(jobId, `Copilot analysis skipped: ${error.message}`);
    }

    // Generate command
    jobStore.updateJob(jobId, { stage: "generate", status: "running" });
    
    const command = buildMigrationCommand({ adoOrg, githubOrg, repoName: adoRepo });
    const instructions = buildCLIInstructions({
      command,
      hasAdoPat: !!params.adoPat,
      hasGithubPat: !!githubPat,
    });

    jobStore.updateJob(jobId, { command, instructions });

    // AI Review
    if (copilotClient) {
      try {
        jobStore.updateJob(jobId, { stage: "review", status: "running" });
        const review = await reviewMigrationScript(copilotClient, {
          scriptContent: command,
          adoOrg,
          githubOrg,
          repo: adoRepo,
        });
        jobStore.updateJob(jobId, { review });
      } catch (error) {
        jobStore.addLog(jobId, `Copilot review skipped: ${error.message}`);
      } finally {
        await copilotClient.stop().catch(() => {});
      }
    }

    jobStore.updateJob(jobId, {
      stage: "completed",
      status: "success",
      completedAt: new Date().toISOString(),
    });

  } catch (error) {
    jobStore.updateJob(jobId, {
      stage: "failed",
      status: "error",
      error: error.message,
      completedAt: new Date().toISOString(),
    });
  }
}

/**
 * Execute GraphQL-based migration
 */
async function startGraphQLMigration(jobId, params) {
  const { adoOrg, adoProject, adoRepo, githubOrg, adoPat, githubPat } = params;

  try {
    jobStore.updateJob(jobId, { stage: "analysis", status: "running" });

    // AI Analysis
    let copilotClient;
    try {
      copilotClient = await createCopilotClient(githubPat);
      
      const analysis = await analyzeMigration(copilotClient, {
        adoOrg,
        githubOrg,
        repo: adoRepo,
      });
      
      jobStore.updateJob(jobId, { analysis });
    } catch (error) {
      jobStore.addLog(jobId, `Copilot analysis skipped: ${error.message}`);
    }

    // Get org ID
    jobStore.updateJob(jobId, { stage: "setup", status: "running" });
    jobStore.addLog(jobId, "Resolving GitHub organization...");
    
    const ownerId = await getOrgId(githubPat, githubOrg);
    
    // Check permissions
    const { login, canAdmin } = await checkOrgPermissions(githubPat, githubOrg);
    
    if (!canAdmin) {
      throw new Error(
        `Permission denied: "${login}" is not an owner of the "${githubOrg}" organization. ` +
        `GitHub Enterprise Importer requires the Organization Owner role.`
      );
    }
    
    jobStore.addLog(jobId, `Authenticated as ${login} (org owner)`);

    // Create migration source
    jobStore.addLog(jobId, "Creating Azure DevOps migration source...");
    const sourceId = await createMigrationSource(githubPat, ownerId);

    // Start migration
    jobStore.updateJob(jobId, { stage: "migrate", status: "running" });
    jobStore.addLog(jobId, `Starting migration of ${adoRepo}...`);
    
    const migration = await startRepositoryMigration(githubPat, {
      sourceId,
      ownerId,
      adoOrg,
      adoProject,
      repoName: adoRepo,
      adoPat,
    });

    const migrationId = migration.id;
    jobStore.updateJob(jobId, { migrationId });
    jobStore.addLog(jobId, `Migration started (ID: ${migrationId})`);

    // Poll status
    const finalMigration = await pollMigrationStatus(
      () => getMigrationStatus(githubPat, migrationId),
      {
        onProgress: ({ state, migration }) => {
          jobStore.addLog(jobId, `Migration state: ${state}`);
        },
      }
    );

    const repoUrl = `https://github.com/${githubOrg}/${adoRepo}`;
    jobStore.updateJob(jobId, { repoUrl });

    // AI Review
    if (copilotClient) {
      try {
        jobStore.updateJob(jobId, { stage: "review", status: "running" });
        const review = await reviewMigrationScript(copilotClient, {
          scriptContent: `GraphQL migration ${migrationId}`,
          adoOrg,
          githubOrg,
          repo: adoRepo,
        });
        jobStore.updateJob(jobId, { review });
      } catch (error) {
        jobStore.addLog(jobId, `Copilot review skipped: ${error.message}`);
      } finally {
        await copilotClient.stop().catch(() => {});
      }
    }

    jobStore.updateJob(jobId, {
      stage: "completed",
      status: "success",
      completedAt: new Date().toISOString(),
    });

  } catch (error) {
    jobStore.updateJob(jobId, {
      stage: "failed",
      status: "error",
      error: error.message,
      completedAt: new Date().toISOString(),
    });
  }
}
