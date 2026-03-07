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
    
    let targetFiles = [];
    try {
      targetFiles = await fetchRepoFiles(githubPat, targetOwner, targetRepo);
      jobStore.addLog(jobId, `Fetched ${targetFiles.filter(f => f.content).length} files`);
    } catch (fetchError) {
      jobStore.addLog(jobId, `Could not fetch target files: ${fetchError.message}. Continuing with empty file list.`);
    }

    // Fetch reference repo files
    jobStore.updateJob(jobId, { stage: "fetch-reference", status: "running" });
    jobStore.addLog(jobId, `Fetching files from ${referenceOwner}/${referenceName}...`);
    
    let referenceFiles = [];
    try {
      referenceFiles = await fetchRepoFiles(githubPat, referenceOwner, referenceName);
      jobStore.addLog(jobId, `Fetched ${referenceFiles.filter(f => f.content).length} reference files`);
    } catch (fetchError) {
      jobStore.addLog(jobId, `Could not fetch reference files: ${fetchError.message}. Continuing with rule-based assessment.`);
    }

    // Run Copilot assessment (with fallback if SDK unavailable)
    jobStore.updateJob(jobId, { stage: "assess", status: "running" });
    
    let assessment;
    let copilotClient;
    try {
      jobStore.addLog(jobId, "Running Copilot assessment...");
      copilotClient = await createCopilotClient(githubPat);

      assessment = await assessRepository(copilotClient, {
        targetOwner,
        targetRepo,
        targetFiles,
        referenceOwner,
        referenceRepo: referenceName,
        referenceFiles,
        maxIssues,
      });
    } catch (copilotError) {
      jobStore.addLog(jobId, `Copilot SDK unavailable: ${copilotError.message}`);
      jobStore.addLog(jobId, "Falling back to rule-based assessment...");
      
      assessment = runRuleBasedAssessment(targetFiles, referenceFiles, maxIssues);
    } finally {
      if (copilotClient) {
        await copilotClient.stop().catch(() => {});
      }
    }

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
      
      try {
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
          createdIssues: (createdIssues || []).map(i => ({
            number: i.number,
            url: i.html_url,
            title: i.title,
          })),
        });
        
        jobStore.addLog(jobId, `Created ${(createdIssues || []).length} issues`);
      } catch (issueError) {
        jobStore.addLog(jobId, `Issue creation failed: ${issueError.message}. Assessment results are still available.`);
      }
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

/**
 * Rule-based assessment fallback when Copilot SDK is unavailable
 * Checks for common GitHub best practice files
 */
function runRuleBasedAssessment(targetFiles, referenceFiles, maxIssues) {
  const targetPaths = new Set(targetFiles.map(f => f.path.toLowerCase()));
  const issues = [];

  const checks = [
    {
      title: "Add a README.md file",
      description: "A README provides essential project documentation including setup instructions, usage, and contribution guidelines. This is the first thing visitors see when they land on your repository.",
      check: () => !targetPaths.has("readme.md"),
      priority: "high",
      category: "documentation",
    },
    {
      title: "Add a LICENSE file",
      description: "A LICENSE file clarifies the terms under which others can use your code. Without it, default copyright applies and others cannot legally use or contribute.",
      check: () => !targetPaths.has("license") && !targetPaths.has("license.md") && !targetPaths.has("license.txt"),
      priority: "high",
      category: "documentation",
    },
    {
      title: "Add a CODEOWNERS file",
      description: "A CODEOWNERS file automatically assigns reviewers for pull requests based on file paths. Add .github/CODEOWNERS to ensure the right people review changes.",
      check: () => !targetPaths.has(".github/codeowners") && !targetPaths.has("codeowners"),
      priority: "medium",
      category: "workflow",
    },
    {
      title: "Add GitHub Actions CI/CD workflows",
      description: "Set up continuous integration and deployment with GitHub Actions. Add workflow files in .github/workflows/ for automated testing, building, and deployment.",
      check: () => !targetFiles.some(f => f.path.toLowerCase().startsWith(".github/workflows/")),
      priority: "high",
      category: "automation",
    },
    {
      title: "Add a .gitignore file",
      description: "A .gitignore file prevents tracking of build artifacts, dependencies, and other files that should not be committed. Use templates from github.com/github/gitignore.",
      check: () => !targetPaths.has(".gitignore"),
      priority: "medium",
      category: "configuration",
    },
    {
      title: "Add branch protection rules",
      description: "Configure branch protection for the main branch to require pull request reviews, status checks, and prevent force pushes. This can be done via Settings > Branches.",
      check: () => true, // Always recommend if not already set up
      priority: "medium",
      category: "security",
    },
    {
      title: "Add a CONTRIBUTING.md file",
      description: "A CONTRIBUTING file guides new contributors on how to participate in your project, including code style, pull request process, and development setup.",
      check: () => !targetPaths.has("contributing.md") && !targetPaths.has(".github/contributing.md"),
      priority: "low",
      category: "documentation",
    },
    {
      title: "Add Dependabot configuration",
      description: "Enable Dependabot to automatically keep your dependencies up to date. Add .github/dependabot.yml to configure automated security and version updates.",
      check: () => !targetPaths.has(".github/dependabot.yml") && !targetPaths.has(".github/dependabot.yaml"),
      priority: "medium",
      category: "security",
    },
    {
      title: "Add issue and PR templates",
      description: "Issue and pull request templates standardize contributions. Add files in .github/ISSUE_TEMPLATE/ and .github/PULL_REQUEST_TEMPLATE.md.",
      check: () => !targetFiles.some(f => f.path.toLowerCase().includes("issue_template") || f.path.toLowerCase().includes("pull_request_template")),
      priority: "low",
      category: "workflow",
    },
    {
      title: "Add a security policy",
      description: "A SECURITY.md file tells users how to report security vulnerabilities responsibly. Add .github/SECURITY.md with disclosure instructions.",
      check: () => !targetPaths.has("security.md") && !targetPaths.has(".github/security.md"),
      priority: "medium",
      category: "security",
    },
  ];

  for (const check of checks) {
    if (issues.length >= maxIssues) break;
    if (check.check()) {
      issues.push({
        title: check.title,
        description: check.description,
        priority: check.priority,
        category: check.category,
      });
    }
  }

  const summary = `Rule-based assessment found ${issues.length} improvement areas for the repository. ` +
    `Checked for: documentation, CI/CD workflows, security configuration, and contribution guidelines. ` +
    `Reference: DevExpGbb/GitHubAssessment best practices.`;

  return { summary, issues };
}
