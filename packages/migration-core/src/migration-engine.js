/**
 * Core migration engine for ADO to GitHub migrations
 * 
 * Handles both CLI-based and GraphQL-based migration workflows
 */

import { execa } from "execa";
import ora from "ora";
import chalk from "chalk";

/**
 * Check if prerequisites are installed (gh CLI and ado2gh extension)
 * @returns {Promise<{ghInstalled: boolean, ado2ghInstalled: boolean}>}
 */
export async function checkPrerequisites() {
  const results = { ghInstalled: false, ado2ghInstalled: false };

  try {
    await execa("gh", ["--version"]);
    results.ghInstalled = true;
  } catch {
    // gh not found
  }

  if (results.ghInstalled) {
    try {
      const { stdout } = await execa("gh", ["extension", "list"]);
      results.ado2ghInstalled = stdout.includes("ado2gh");
    } catch {
      // extension list failed
    }
  }

  return results;
}

/**
 * Generate migration script using gh ado2gh
 * @param {object} params - Generation parameters
 * @param {string} params.adoOrg - ADO organization
 * @param {string} params.githubOrg - Target GitHub org
 * @param {string} params.outputFile - Output script path
 * @param {function} [onProgress] - Progress callback
 * @returns {Promise<string>} Path to generated script
 */
export async function generateMigrationScript({ adoOrg, githubOrg, outputFile }, onProgress) {
  const spinner = onProgress ? null : ora("Generating migration script…").start();

  const cmdArgs = [
    "ado2gh",
    "generate-script",
    "--ado-org", adoOrg,
    "--github-org", githubOrg,
    "--output", outputFile,
  ];

  try {
    const { stdout, stderr } = await execa("gh", cmdArgs);
    if (onProgress) {
      onProgress({ stage: "generate", status: "success", message: "Script generated" });
    } else {
      spinner?.succeed(`Migration script generated → ${chalk.green(outputFile)}`);
    }
    return outputFile;
  } catch (error) {
    if (onProgress) {
      onProgress({ stage: "generate", status: "error", message: error.message });
    } else {
      spinner?.fail("Failed to generate migration script.");
    }
    throw error;
  }
}

/**
 * Build migration command for CLI execution
 * @param {object} params - Migration parameters
 * @param {string} params.adoOrg - ADO organization
 * @param {string} params.githubOrg - Target GitHub org
 * @param {string} params.repoName - Repository name
 * @returns {string} Migration command
 */
export function buildMigrationCommand({ adoOrg, githubOrg, repoName }) {
  const sanitized = repoName.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `gh ado2gh generate-script --ado-org ${adoOrg} --github-org ${githubOrg} --output migrate-${sanitized}.sh`;
}

/**
 * Build CLI instructions for manual execution
 * @param {object} params - Parameters
 * @param {string} params.command - Migration command
 * @param {boolean} params.hasAdoPat - Whether ADO PAT is configured
 * @param {boolean} params.hasGithubPat - Whether GitHub PAT is configured
 * @returns {string[]} Array of instruction strings
 */
export function buildCLIInstructions({ command, hasAdoPat, hasGithubPat }) {
  return [
    "1. Install the GitHub CLI: https://cli.github.com/",
    "2. Install the ado2gh extension: gh extension install github/gh-ado2gh",
    "3. Set environment variables:",
    `   export ADO_PAT=${hasAdoPat ? "***" : "<your-ado-pat>"}`,
    `   export GH_PAT=${hasGithubPat ? "***" : "<your-github-pat>"}`,
    "4. Run the command:",
    `   ${command}`,
    "5. Review and execute the generated script",
  ];
}

/**
 * Poll migration status until completion
 * @param {function} getStatus - Function that returns current migration status
 * @param {object} options - Polling options
 * @param {number} [options.intervalMs=5000] - Poll interval in milliseconds
 * @param {number} [options.maxPolls=360] - Maximum number of polls (default 30 min)
 * @param {function} [options.onProgress] - Progress callback
 * @returns {Promise<object>} Final migration state
 */
export async function pollMigrationStatus(getStatus, { intervalMs = 5000, maxPolls = 360, onProgress } = {}) {
  for (let i = 0; i < maxPolls; i++) {
    const migration = await getStatus();
    const state = migration?.state;

    if (onProgress) {
      onProgress({ state, migration });
    }

    if (state === "SUCCEEDED") {
      return migration;
    }
    
    if (state === "FAILED" || state === "FAILED_VALIDATION") {
      throw new Error(
        `Migration failed: ${migration.failureReason || "unknown reason"}${
          migration.migrationLogUrl ? ` — log: ${migration.migrationLogUrl}` : ""
        }`
      );
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new Error(`Migration timed out after ${(maxPolls * intervalMs) / 60000} minutes.`);
}

/**
 * Parse Azure DevOps URL to extract org/project/repo
 * @param {string} url - ADO page URL
 * @returns {{organization: string, project: string, repository: string}|null}
 */
export function parseAdoUrl(url) {
  // dev.azure.com/{org}/{project}/_git/{repo}
  const devAzureMatch = url.match(/dev\.azure\.com\/([^/]+)\/([^/]+)\/_git\/([^/?]+)/);
  if (devAzureMatch) {
    return {
      organization: devAzureMatch[1],
      project: devAzureMatch[2],
      repository: devAzureMatch[3],
    };
  }

  // {org}.visualstudio.com/{project}/_git/{repo}
  const vsMatch = url.match(/([^.]+)\.visualstudio\.com\/([^/]+)\/_git\/([^/?]+)/);
  if (vsMatch) {
    return {
      organization: vsMatch[1],
      project: vsMatch[2],
      repository: vsMatch[3],
    };
  }

  return null;
}
