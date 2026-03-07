/**
 * Assessment API routes
 */

import {
  createCopilotClient,
  fetchRepoFiles,
  assessRepository,
  createAssessmentIssues,
} from "@ado-migrator/migration-core";
import { jobStore } from "../services/job-store.js";

const DEFAULT_REFERENCE_REPO = "DevExpGbb/GitHubAssessment";

/**
 * @param {import('fastify').FastifyInstance} fastify
 */
export async function assessmentRoutes(fastify) {
  
  // Start a new assessment
  fastify.post("/", async (request, reply) => {
    const {
      targetOwner,
      targetRepo,
      githubPat,
      referenceRepo = DEFAULT_REFERENCE_REPO,
      maxIssues = 5,
      createIssues = true,
      dryRun = false,
    } = request.body;

    // Validation
    if (!targetOwner || !targetRepo || !githubPat) {
      return reply.code(400).send({
        error: "Missing required fields",
        required: ["targetOwner", "targetRepo", "githubPat"],
      });
    }

    // Parse reference repo
    const [referenceOwner, referenceName] = referenceRepo.split("/");
    if (!referenceOwner || !referenceName) {
      return reply.code(400).send({
        error: "Invalid referenceRepo format. Expected: owner/repo",
      });
    }

    // Create job
    const jobId = `assessment-${Date.now()}`;
    jobStore.createJob(jobId, {
      type: "assessment",
      targetOwner,
      targetRepo,
      referenceRepo,
      maxIssues,
      createIssues,
      dryRun,
    });

    // Start assessment in background
    startAssessment(jobId, {
      targetOwner,
      targetRepo,
      referenceOwner,
      referenceName,
      githubPat,
      maxIssues,
      createIssues,
      dryRun,
    });

    return { jobId, status: "started" };
  });

  // Get assessment status
  fastify.get("/:jobId", async (request, reply) => {
    const { jobId } = request.params;
    const job = jobStore.getJob(jobId);

    if (!job) {
      return reply.code(404).send({ error: "Job not found" });
    }

    return job;
  });

  // Get all assessments
  fastify.get("/", async (request, reply) => {
    const jobs = jobStore.getAllJobs().filter(j => j.type === "assessment");
    return { jobs };
  });
}

/**
 * Execute repository assessment
 */
async function startAssessment(jobId, params) {
  const {
    targetOwner,
    targetRepo,
    referenceOwner,
    referenceName,
    githubPat,
    maxIssues,
    createIssues,
    dryRun,
  } = params;

  try {
    // Fetch target repo files
    jobStore.updateJob(jobId, { stage: "fetch-target", status: "running" });
    jobStore.addLog(jobId, `Fetching files from ${targetOwner}/${targetRepo}...`);
    
    const targetFiles = await fetchRepoFiles(githubPat, targetOwner, targetRepo);
    jobStore.addLog(jobId, `Fetched ${targetFiles.filter(f => f.content).length} files`);

    // Fetch reference repo files
    jobStore.updateJob(jobId, { stage: "fetch-reference", status: "running" });
    jobStore.addLog(jobId, `Fetching files from ${referenceOwner}/${referenceName}...`);
    
    const referenceFiles = await fetchRepoFiles(githubPat, referenceOwner, referenceName);
    jobStore.addLog(jobId, `Fetched ${referenceFiles.filter(f => f.content).length} reference files`);

    // Run Copilot assessment
    jobStore.updateJob(jobId, { stage: "assess", status: "running" });
    jobStore.addLog(jobId, "Running Copilot assessment...");
    
    const copilotClient = await createCopilotClient(githubPat);

    const assessment = await assessRepository(copilotClient, {
      targetOwner,
      targetRepo,
      targetFiles,
      referenceOwner,
      referenceRepo: referenceName,
      referenceFiles,
      maxIssues,
    });

    jobStore.updateJob(jobId, {
      assessment: {
        summary: assessment.summary,
        issueCount: assessment.issues.length,
      },
    });
    jobStore.addLog(jobId, `Assessment complete. Found ${assessment.issues.length} improvement areas.`);

    // Create issues if requested
    if (createIssues) {
      jobStore.updateJob(jobId, { stage: "create-issues", status: "running" });
      
      const createdIssues = await createAssessmentIssues(githubPat, {
        owner: targetOwner,
        repo: targetRepo,
        issues: assessment.issues,
        dryRun,
        onProgress: (progress) => {
          jobStore.addLog(jobId, progress.message);
        },
      });

      jobStore.updateJob(jobId, {
        createdIssues: createdIssues.map(i => ({
          number: i.number,
          url: i.html_url,
          title: i.title,
        })),
      });
      
      jobStore.addLog(jobId, `Created ${createdIssues.length} issues`);
    }

    jobStore.updateJob(jobId, {
      stage: "completed",
      status: "success",
      completedAt: new Date().toISOString(),
      result: assessment,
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
