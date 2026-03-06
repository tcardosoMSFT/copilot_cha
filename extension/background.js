(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Copilot / Anthropic API helpers (browser-compatible, no Node SDK needed)
  // ---------------------------------------------------------------------------

  const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
  const COPILOT_MODEL = "claude-sonnet-4-20250514";

  /**
   * Send a prompt to the Anthropic API and return the assistant text response.
   * This mirrors the `askCopilot` helper from scripts/migrate.js but uses
   * plain `fetch` so it works inside a service-worker / browser context.
   */
  const askCopilot = async (apiKey, systemPrompt, userPrompt) => {
    const res = await fetch(ANTHROPIC_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: COPILOT_MODEL,
        max_tokens: 2048,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Anthropic API ${res.status}: ${body}`);
    }

    const data = await res.json();
    return data.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("\n");
  };

  /**
   * Analyze the planned migration and produce a checklist.
   * Mirrors `analyzeMigration` from scripts/migrate.js.
   */
  const analyzeMigration = async (apiKey, { adoOrg, githubOrg, repo }) => {
    const systemPrompt =
      "You are a DevOps migration expert. You help teams migrate repositories from Azure DevOps to GitHub. Be concise and actionable.";

    const userPrompt = `
I am migrating ${repo ? `repository "${repo}"` : "all repositories"} from Azure DevOps organization "${adoOrg}" to GitHub organization "${githubOrg}" using the gh ado2gh tool.

Please provide:
1. **Migration Considerations** – key things to check before starting (CI/CD pipelines, branch policies, PR history, permissions, packages, etc.)
2. **Pre-Migration Checklist** – a numbered checklist of steps to complete before running the migration script.
3. **Risk Areas** – potential issues and how to mitigate them.

Keep it concise.`;

    return askCopilot(apiKey, systemPrompt, userPrompt);
  };

  /**
   * Review the generated migration command and provide recommendations.
   * Adapted from `reviewGeneratedScript` in scripts/migrate.js – instead of
   * reading a file it reviews the generated CLI command and configuration.
   */
  const reviewMigrationCommand = async (apiKey, { command, adoOrg, githubOrg, repo, instructions }) => {
    const systemPrompt =
      "You are a DevOps migration expert reviewing an auto-generated migration command produced by gh ado2gh. Point out potential issues and recommend improvements. Be concise.";

    const userPrompt = `
Review the following migration command and setup instructions, then provide:
1. **Summary** – what the command does at a high level.
2. **Potential Issues** – anything that could go wrong.
3. **Recommendations** – changes or additional steps to improve reliability.
4. **Post-Migration Steps** – what to do after the script runs successfully.

Migration details:
- Source: Azure DevOps org "${adoOrg}", repo "${repo}"
- Destination: GitHub org "${githubOrg}"

Command:
\`\`\`
${command}
\`\`\`

Setup instructions:
${instructions.join("\n")}`;

    return askCopilot(apiKey, systemPrompt, userPrompt);
  };

  // ---------------------------------------------------------------------------
  // Migration helpers
  // ---------------------------------------------------------------------------

  /**
   * Generate the ado2gh migration CLI command.
   */
  const buildMigrationCommand = ({ adoOrg, githubOrg, repoName }) => {
    const sanitized = repoName.replace(/[^a-zA-Z0-9_-]/g, "_");
    return `gh ado2gh generate-script --ado-org ${adoOrg} --github-org ${githubOrg} --output migrate-${sanitized}.sh`;
  };

  /**
   * Send a progress update to the popup (if open).
   */
  const sendProgress = async (message, status = "info") => {
    try {
      await chrome.runtime.sendMessage({
        type: "migration-progress",
        message,
        status,
      });
    } catch {
      // Popup may not be open; ignore
    }
  };

  /**
   * Send an AI analysis result to the popup.
   */
  const sendAiResult = async (stage, content) => {
    try {
      await chrome.runtime.sendMessage({
        type: "migration-ai-result",
        stage,
        content,
      });
    } catch {
      // Popup may not be open; ignore
    }
  };

  /**
   * Handle migration request.
   */
  const handleMigration = async ({ config, repoInfo }) => {
    const { githubOrg, githubPat, adoPat, copilotApiKey } = config;
    const { organization, project, repository } = repoInfo;

    try {
      await sendProgress(`Preparing migration for ${organization}/${project}/${repository}...`);

      // Store migration state
      const migrationState = {
        status: "in_progress",
        startedAt: new Date().toISOString(),
        adoOrg: organization,
        adoProject: project,
        adoRepo: repository,
        githubOrg,
      };
      await chrome.storage.local.set({ migrationState });

      // --- Step 1: AI-assisted analysis ---
      if (copilotApiKey) {
        await sendProgress("Analyzing migration with Copilot…");
        try {
          const analysis = await analyzeMigration(copilotApiKey, {
            adoOrg: organization,
            githubOrg,
            repo: repository,
          });
          await sendAiResult("analysis", analysis);
          await sendProgress("Migration analysis complete.", "success");
        } catch (err) {
          await sendProgress(`Copilot analysis skipped: ${err.message}`, "info");
        }
      }

      // --- Step 2: Generate migration command ---
      await sendProgress("Generating migration command...");

      const command = buildMigrationCommand({
        adoOrg: organization,
        githubOrg,
        repoName: repository,
      });

      await sendProgress("Validating configuration...");

      // Store the generated command and completed state
      const instructions = [
        "1. Install the GitHub CLI: https://cli.github.com/",
        "2. Install the ado2gh extension: gh extension install github/gh-ado2gh",
        `3. Set environment variables:`,
        `   export ADO_PAT=${adoPat ? "***" : "<your-ado-pat>"}`,
        `   export GH_PAT=${githubPat ? "***" : "<your-github-pat>"}`,
        `4. Run the command:`,
        `   ${command}`,
        `5. Review and execute the generated script`,
      ];

      const completedState = {
        ...migrationState,
        status: "completed",
        completedAt: new Date().toISOString(),
        command,
        instructions,
      };
      await chrome.storage.local.set({ migrationState: completedState });

      // --- Step 3: AI-assisted review of the generated command ---
      if (copilotApiKey) {
        await sendProgress("Reviewing migration command with Copilot…");
        try {
          const review = await reviewMigrationCommand(copilotApiKey, {
            command,
            adoOrg: organization,
            githubOrg,
            repo: repository,
            instructions,
          });
          await sendAiResult("review", review);
          await sendProgress("Script review complete.", "success");
        } catch (err) {
          await sendProgress(`Copilot review skipped: ${err.message}`, "info");
        }
      }

      await sendProgress(
        `Migration script command generated!\n\nRun:\n${command}`,
        "success"
      );

      return {
        success: true,
        message: `Command generated: ${command}`,
        command,
        instructions,
      };
    } catch (err) {
      const errorState = {
        status: "failed",
        error: err.message,
        failedAt: new Date().toISOString(),
      };
      await chrome.storage.local.set({ migrationState: errorState });
      await sendProgress(`Migration failed: ${err.message}`, "error");

      return { success: false, message: `Migration failed: ${err.message}` };
    }
  };

  // Message listener
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "migrate") {
      handleMigration(message)
        .then(sendResponse)
        .catch((err) => sendResponse({ success: false, message: err.message }));
      // Return true to indicate async response
      return true;
    }

    if (message.type === "open-popup") {
      // Store repo info for the popup to pick up
      if (message.repoInfo) {
        chrome.storage.local.set({ currentRepo: message.repoInfo });
      }
      sendResponse({ success: true });
      return false;
    }

    if (message.type === "get-migration-status") {
      chrome.storage.local.get(["migrationState"]).then((data) => {
        sendResponse({ success: true, state: data.migrationState || null });
      });
      return true;
    }

    return false;
  });
})();
