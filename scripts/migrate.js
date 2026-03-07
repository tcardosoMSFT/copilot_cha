#!/usr/bin/env node

/**
 * ADO to GitHub Migration Script
 *
 * Uses `gh ado2gh generate-script` to produce a migration script and
 * integrates the GitHub Copilot SDK to provide
 * AI-assisted migration guidance, checklists, and script review.
 *
 * Usage:
 *   node migrate.js --ado-org SOURCE --github-org DEST [--ado-pat PAT] [--github-pat PAT] [--repo REPO]
 */

import { parseArgs } from "node:util";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { CopilotClient } from "@github/copilot-sdk";
import { execa } from "execa";
import chalk from "chalk";
import ora from "ora";

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

const { values: args } = parseArgs({
  options: {
    "ado-org":     { type: "string" },
    "github-org":  { type: "string" },
    "ado-pat":     { type: "string" },
    "github-pat":  { type: "string" },
    repo:          { type: "string" },
    help:          { type: "boolean", short: "h" },
  },
  strict: false,
});

function printUsage() {
  console.log(`
${chalk.bold("ADO → GitHub Migration Script")}

${chalk.yellow("Usage:")}
  node migrate.js --ado-org <SOURCE> --github-org <DEST> [options]

${chalk.yellow("Required:")}
  --ado-org       Azure DevOps organization name
  --github-org    Target GitHub organization name

${chalk.yellow("Optional:")}
  --ado-pat       Azure DevOps personal access token (or set ADO_PAT env var)
  --github-pat    GitHub personal access token (or set GH_PAT env var)
  --repo          Migrate a single repository instead of the whole org
  -h, --help      Show this help message
`);
}

// ---------------------------------------------------------------------------
// Copilot SDK helper
// ---------------------------------------------------------------------------

/**
 * Create a CopilotClient instance.
 * Supports authentication via the logged-in Copilot CLI user, or
 * GH_PAT / GITHUB_TOKEN / GH_TOKEN environment variables.
 */
function createCopilotClient() {
  const githubToken =
    process.env.GH_PAT ||
    process.env.GITHUB_TOKEN ||
    process.env.GH_TOKEN ||
    undefined;

  return new CopilotClient({
    ...(githubToken ? { githubToken } : {}),
  });
}

/**
 * Send a prompt to the Copilot SDK and return the assistant's text response.
 * Creates a temporary session with the given system prompt, sends the user
 * prompt, and returns the model's reply.
 */
async function askCopilot(client, systemPrompt, userPrompt) {
  const session = await client.createSession({
    model: "gpt-4.1",
    systemMessage: {
      mode: "replace",
      content: systemPrompt,
    },
    infiniteSessions: { enabled: false },
  });

  try {
    const response = await session.sendAndWait({ prompt: userPrompt });
    return response?.data?.content || "";
  } finally {
    await session.disconnect();
  }
}

// ---------------------------------------------------------------------------
// Pre-flight checks
// ---------------------------------------------------------------------------

/**
 * Verify that `gh` CLI and the `ado2gh` extension are installed.
 */
export async function checkPrerequisites() {
  const spinner = ora("Checking prerequisites…").start();

  try {
    await execa("gh", ["--version"]);
  } catch {
    spinner.fail("GitHub CLI (gh) is not installed or not on PATH.");
    console.log(
      chalk.dim("  Install it from https://cli.github.com/ and try again.")
    );
    throw new Error("gh CLI not found");
  }

  try {
    const { stdout } = await execa("gh", ["extension", "list"]);
    if (!stdout.includes("ado2gh")) {
      throw new Error("missing");
    }
  } catch {
    spinner.fail("gh ado2gh extension is not installed.");
    console.log(
      chalk.dim("  Install it with: gh extension install github/gh-ado2gh")
    );
    throw new Error("ado2gh extension not found");
  }

  spinner.succeed("Prerequisites OK – gh CLI and ado2gh extension found.");
}

// ---------------------------------------------------------------------------
// AI-assisted analysis
// ---------------------------------------------------------------------------

/**
 * Use Copilot SDK to analyze the planned migration and produce a checklist.
 */
export async function analyzeMigration(client, { adoOrg, githubOrg, repo }) {
  const spinner = ora("Analyzing migration with Copilot…").start();

  const systemPrompt = `You are a DevOps migration expert. You help teams migrate repositories from Azure DevOps to GitHub. Be concise and actionable.`;

  const userPrompt = `
I am migrating ${repo ? `repository "${repo}"` : "all repositories"} from Azure DevOps organization "${adoOrg}" to GitHub organization "${githubOrg}" using the gh ado2gh tool.

Please provide:
1. **Migration Considerations** – key things to check before starting (CI/CD pipelines, branch policies, PR history, permissions, packages, etc.)
2. **Pre-Migration Checklist** – a numbered checklist of steps to complete before running the migration script.
3. **Risk Areas** – potential issues and how to mitigate them.

Keep it concise.`;

  try {
    const analysis = await askCopilot(client, systemPrompt, userPrompt);
    spinner.succeed("Migration analysis complete.");
    console.log(`\n${chalk.cyan.bold("── Copilot Migration Analysis ──")}\n`);
    console.log(analysis);
    console.log();
    return analysis;
  } catch (error) {
    spinner.warn("Could not reach Copilot SDK – skipping AI analysis.");
    console.log(chalk.dim(`  (${error.message})`));
    return null;
  }
}

// ---------------------------------------------------------------------------
// Generate migration script via gh ado2gh
// ---------------------------------------------------------------------------

/**
 * Run `gh ado2gh generate-script` and return the path to the generated file.
 */
export async function generateMigrationScript({ adoOrg, githubOrg, outputFile }) {
  const spinner = ora("Generating migration script with gh ado2gh…").start();

  const cmdArgs = [
    "ado2gh",
    "generate-script",
    "--ado-org", adoOrg,
    "--github-org", githubOrg,
    "--output", outputFile,
  ];

  try {
    const { stdout, stderr } = await execa("gh", cmdArgs);
    if (stdout) console.log(chalk.dim(stdout));
    if (stderr) console.log(chalk.dim(stderr));
    spinner.succeed(`Migration script generated → ${chalk.green(outputFile)}`);
    return outputFile;
  } catch (error) {
    spinner.fail("Failed to generate migration script.");
    console.error(chalk.red(error.message));
    throw error;
  }
}

// ---------------------------------------------------------------------------
// AI-assisted script review
// ---------------------------------------------------------------------------

/**
 * Use Copilot SDK to review the generated migration script.
 */
export async function reviewGeneratedScript(client, scriptPath) {
  if (!existsSync(scriptPath)) {
    console.log(chalk.yellow(`Script file not found at ${scriptPath} – skipping review.`));
    return null;
  }

  const spinner = ora("Reviewing generated script with Copilot…").start();

  const scriptContent = await readFile(scriptPath, "utf-8");

  // Truncate very large scripts to stay within token limits
  const maxChars = 12_000;
  const truncated =
    scriptContent.length > maxChars
      ? scriptContent.slice(0, maxChars) + "\n\n[…truncated…]"
      : scriptContent;

  const systemPrompt = `You are a DevOps migration expert reviewing an auto-generated migration script produced by gh ado2gh. Point out potential issues and recommend improvements. Be concise.`;

  const userPrompt = `
Review the following migration script and provide:
1. **Summary** – what the script does at a high level.
2. **Potential Issues** – anything that could go wrong.
3. **Recommendations** – changes or additional steps to improve reliability.
4. **Post-Migration Steps** – what to do after the script runs successfully.

\`\`\`bash
${truncated}
\`\`\``;

  try {
    const review = await askCopilot(client, systemPrompt, userPrompt);
    spinner.succeed("Script review complete.");
    console.log(`\n${chalk.cyan.bold("── Copilot Script Review ──")}\n`);
    console.log(review);
    console.log();
    return review;
  } catch (error) {
    spinner.warn("Could not reach Copilot SDK – skipping script review.");
    console.log(chalk.dim(`  (${error.message})`));
    return null;
  }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

function printSummary(outputFile) {
  console.log(chalk.green.bold("\n✔ Migration preparation complete!\n"));
  console.log(chalk.bold("Next steps:"));
  console.log(`  1. Review the generated script: ${chalk.cyan(outputFile)}`);
  console.log(`  2. Set required environment variables (GH_PAT, ADO_PAT)`);
  console.log(`  3. Run the script:  ${chalk.cyan(`bash ${outputFile}`)}`);
  console.log(`  4. Verify migrated repos in the target GitHub org`);
  console.log(`  5. Update CI/CD pipelines, branch protections, and webhooks`);
  console.log();
}

// ---------------------------------------------------------------------------
// Main orchestration
// ---------------------------------------------------------------------------

export async function migrate(options = {}) {
  const adoOrg    = options.adoOrg    || args["ado-org"];
  const githubOrg = options.githubOrg || args["github-org"];
  const adoPat    = options.adoPat    || args["ado-pat"]    || process.env.ADO_PAT;
  const githubPat = options.githubPat || args["github-pat"] || process.env.GH_PAT;
  const repo      = options.repo      || args.repo;

  if (!adoOrg || !githubOrg) {
    printUsage();
    throw new Error("--ado-org and --github-org are required.");
  }

  // Expose PATs as env vars for gh ado2gh
  if (adoPat)    process.env.ADO_PAT = adoPat;
  if (githubPat) process.env.GH_PAT  = githubPat;

  console.log(chalk.bold.blue("\n🚀 ADO → GitHub Migration\n"));
  console.log(`  Source:      ${chalk.yellow(adoOrg)} (Azure DevOps)`);
  console.log(`  Destination: ${chalk.yellow(githubOrg)} (GitHub)`);
  if (repo) console.log(`  Repository:  ${chalk.yellow(repo)}`);
  console.log();

  // Step 1 – Pre-flight
  await checkPrerequisites();

  // Step 2 – AI analysis
  let client;
  try {
    client = createCopilotClient();
    await client.start();
  } catch {
    console.log(chalk.dim("Copilot SDK not configured – continuing without AI assistance."));
    client = null;
  }

  if (client) {
    await analyzeMigration(client, { adoOrg, githubOrg, repo });
  }

  // Step 3 – Generate migration script
  const outputFile = path.join(process.cwd(), "migrate-script.sh");
  await generateMigrationScript({ adoOrg, githubOrg, outputFile });

  // Step 4 – AI review of generated script
  if (client) {
    await reviewGeneratedScript(client, outputFile);
  }

  // Step 5 – Cleanup & Summary
  if (client) {
    await client.stop();
  }
  printSummary(outputFile);

  return { outputFile };
}

// ---------------------------------------------------------------------------
// Run if invoked directly
// ---------------------------------------------------------------------------

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1"));

if (isDirectRun || process.argv[1]?.endsWith("migrate.js")) {
  if (args.help) {
    printUsage();
    process.exit(0);
  }

  migrate().catch((err) => {
    console.error(chalk.red(`\nError: ${err.message}`));
    process.exit(1);
  });
}
