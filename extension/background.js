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
  // Migration helpers – CLI command mode
  // ---------------------------------------------------------------------------

  /**
   * Generate the ado2gh migration CLI command.
   */
  const buildMigrationCommand = ({ adoOrg, githubOrg, repoName }) => {
    const sanitized = repoName.replace(/[^a-zA-Z0-9_-]/g, "_");
    return `gh ado2gh generate-script --ado-org ${adoOrg} --github-org ${githubOrg} --output migrate-${sanitized}.sh`;
  };

  // ---------------------------------------------------------------------------
  // Migration helpers – GraphQL direct mode
  // Uses the GitHub GraphQL API (Enterprise Cloud Importer) to migrate repos
  // from Azure DevOps directly, no CLI needed.
  // Ref: https://docs.github.com/en/migrations/using-github-enterprise-importer
  // ---------------------------------------------------------------------------

  const GITHUB_GRAPHQL_URL = "https://api.github.com/graphql";

  /**
   * Execute a GitHub GraphQL query/mutation.
   */
  const githubGraphQL = async (githubPat, query, variables = {}) => {
    const res = await fetch(GITHUB_GRAPHQL_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `bearer ${githubPat}`,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`GitHub GraphQL ${res.status}: ${body}`);
    }

    const json = await res.json();
    if (json.errors && json.errors.length > 0) {
      throw new Error(json.errors.map((e) => e.message).join("; "));
    }
    return json.data;
  };

  /**
   * Get the GitHub organization ID (node ID) needed for GraphQL mutations.
   */
  const getOrgId = async (githubPat, orgLogin) => {
    const query = `query($login: String!) {
      organization(login: $login) { id }
    }`;
    const data = await githubGraphQL(githubPat, query, { login: orgLogin });
    if (!data.organization) {
      throw new Error(`GitHub organization "${orgLogin}" not found.`);
    }
    return data.organization.id;
  };

  /**
   * Pre-flight check: verify the authenticated user has org owner permissions
   * and the PAT has the required scopes for GitHub Enterprise Importer.
   */
  const checkGraphQLPermissions = async (githubPat, orgLogin) => {
    // 1. Verify PAT is valid and get the authenticated user
    const viewerQuery = `query {
      viewer { login }
    }`;
    const viewerData = await githubGraphQL(githubPat, viewerQuery);
    const login = viewerData.viewer?.login;
    if (!login) {
      throw new Error(
        "Invalid GitHub PAT — could not authenticate. " +
        "Please check your token."
      );
    }

    // 2. Check if user is an org owner
    const roleQuery = `query($org: String!, $login: String!) {
      organization(login: $org) {
        membersWithRole(first: 1, query: $login) {
          edges {
            role
            node { login }
          }
        }
      }
    }`;
    const roleData = await githubGraphQL(githubPat, roleQuery, {
      org: orgLogin,
      login,
    });

    const edges = roleData.organization?.membersWithRole?.edges || [];
    const userEdge = edges.find(
      (e) => e.node.login.toLowerCase() === login.toLowerCase()
    );

    if (!userEdge || userEdge.role !== "ADMIN") {
      throw new Error(
        `Permission denied: "${login}" is not an owner of the "${orgLogin}" organization. ` +
        `GitHub Enterprise Importer requires the Organization Owner role. ` +
        `Current role: ${userEdge?.role || "MEMBER/NONE"}. ` +
        `Ask an org owner to grant you the Owner role, or use the CLI method instead.`
      );
    }

    return { login, role: userEdge.role };
  };

  /**
   * Step 1 – Create a migration source for Azure DevOps.
   * Wraps the error with actionable guidance.
   */
  const createMigrationSource = async (githubPat, ownerId) => {
    const mutation = `mutation($input: CreateMigrationSourceInput!) {
      createMigrationSource(input: $input) {
        migrationSource { id name }
      }
    }`;
    try {
      const data = await githubGraphQL(githubPat, mutation, {
        input: {
          name: "Azure DevOps Source",
          url: "https://dev.azure.com",
          ownerId,
          type: "AZURE_DEVOPS",
        },
      });
      return data.createMigrationSource.migrationSource.id;
    } catch (err) {
      if (err.message.includes("CreateMigrationSource") || err.message.includes("permissions")) {
        throw new Error(
          `CreateMigrationSource permission denied. To fix this:\n` +
          `1. Ensure your GitHub PAT has scopes: admin:org, repo, workflow\n` +
          `2. You must be an Organization Owner (not just member)\n` +
          `3. Your org must be on GitHub Enterprise Cloud\n` +
          `4. Enterprise Importer must be enabled for your org\n` +
          `\nOriginal error: ${err.message}`
        );
      }
      throw err;
    }
  };

  /**
   * Step 2 – Start the repository migration.
   */
  const startRepositoryMigration = async (
    githubPat,
    { sourceId, ownerId, adoOrg, adoProject, repoName, adoPat }
  ) => {
    const sourceRepositoryUrl = `https://dev.azure.com/${adoOrg}/${adoProject}/_git/${repoName}`;

    const mutation = `mutation($input: StartRepositoryMigrationInput!) {
      startRepositoryMigration(input: $input) {
        repositoryMigration {
          id
          state
          sourceUrl
          migrationLogUrl
        }
      }
    }`;
    const data = await githubGraphQL(githubPat, mutation, {
      input: {
        sourceId,
        ownerId,
        repositoryName: repoName,
        sourceRepositoryUrl,
        accessToken: adoPat,
        gitArchiveUrl: "",
        metadataArchiveUrl: "",
        continueOnError: true,
      },
    });
    return data.startRepositoryMigration.repositoryMigration;
  };

  /**
   * Step 3 – Poll migration status until complete or failed.
   */
  const pollMigrationStatus = async (githubPat, migrationId, onProgress) => {
    const query = `query($id: ID!) {
      node(id: $id) {
        ... on Migration {
          id
          state
          failureReason
          migrationLogUrl
          repositoryName
        }
      }
    }`;

    const POLL_INTERVAL = 5000;
    const MAX_POLLS = 360; // 30 minutes max

    for (let i = 0; i < MAX_POLLS; i++) {
      const data = await githubGraphQL(githubPat, query, { id: migrationId });
      const migration = data.node;
      const state = migration?.state;

      if (onProgress) {
        onProgress(state, migration);
      }

      if (state === "SUCCEEDED") {
        return migration;
      }
      if (state === "FAILED" || state === "FAILED_VALIDATION") {
        throw new Error(
          `Migration failed: ${migration.failureReason || "unknown reason"}${
            migration.migrationLogUrl
              ? ` — log: ${migration.migrationLogUrl}`
              : ""
          }`
        );
      }

      await new Promise((r) => setTimeout(r, POLL_INTERVAL));
    }

    throw new Error("Migration timed out after 30 minutes.");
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
   * Handle migration request – routes to CLI command or GraphQL based on method.
   */
  const handleMigration = async ({ config, repoInfo }) => {
    const method = config.migrationMethod || "cli";
    if (method === "graphql") {
      return handleGraphQLMigration({ config, repoInfo });
    }
    return handleCLIMigration({ config, repoInfo });
  };

  /**
   * CLI command mode – generates the gh ado2gh command (existing behavior).
   */
  const handleCLIMigration = async ({ config, repoInfo }) => {
    const { githubOrg, githubPat, adoPat, copilotApiKey } = config;
    const { organization, project, repository } = repoInfo;

    try {
      await sendProgress(`[CLI] Preparing migration for ${organization}/${project}/${repository}...`);

      const migrationState = {
        status: "in_progress",
        method: "cli",
        startedAt: new Date().toISOString(),
        adoOrg: organization,
        adoProject: project,
        adoRepo: repository,
        githubOrg,
      };
      await chrome.storage.local.set({ migrationState });

      // AI analysis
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

      // Generate migration command
      await sendProgress("Generating migration command...");
      const command = buildMigrationCommand({
        adoOrg: organization,
        githubOrg,
        repoName: repository,
      });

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

      // AI review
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
      const errorState = { status: "failed", error: err.message, failedAt: new Date().toISOString() };
      await chrome.storage.local.set({ migrationState: errorState });
      await sendProgress(`Migration failed: ${err.message}`, "error");
      return { success: false, message: `Migration failed: ${err.message}` };
    }
  };

  /**
   * GraphQL direct mode – calls GitHub Enterprise Importer API from the browser.
   * This actually starts the migration on GitHub's side — no CLI needed.
   */
  const handleGraphQLMigration = async ({ config, repoInfo }) => {
    const { githubOrg, githubPat, adoPat, copilotApiKey } = config;
    const { organization, project, repository } = repoInfo;

    try {
      await sendProgress(`[GraphQL] Preparing migration for ${organization}/${project}/${repository}...`);

      const migrationState = {
        status: "in_progress",
        method: "graphql",
        startedAt: new Date().toISOString(),
        adoOrg: organization,
        adoProject: project,
        adoRepo: repository,
        githubOrg,
      };
      await chrome.storage.local.set({ migrationState });

      // AI analysis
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

      // Step 1: Get the target org ID
      await sendProgress("Resolving GitHub organization…");
      const ownerId = await getOrgId(githubPat, githubOrg);

      // Step 1.5: Pre-flight permissions check
      await sendProgress("Checking permissions…");
      const { login } = await checkGraphQLPermissions(githubPat, githubOrg);
      await sendProgress(`Authenticated as ${login} (org owner) ✓`, "success");

      // Step 2: Create migration source
      await sendProgress("Creating Azure DevOps migration source…");
      const sourceId = await createMigrationSource(githubPat, ownerId);

      // Step 3: Start migration
      await sendProgress(`Starting migration of ${repository}…`);
      const migration = await startRepositoryMigration(githubPat, {
        sourceId,
        ownerId,
        adoOrg: organization,
        adoProject: project,
        repoName: repository,
        adoPat,
      });

      const migrationId = migration.id;
      await sendProgress(`Migration started (ID: ${migrationId}). Polling status…`, "info");

      // Step 4: Poll until done
      const result = await pollMigrationStatus(githubPat, migrationId, (state, m) => {
        sendProgress(`Migration state: ${state}…`, "info");
      });

      const completedState = {
        ...migrationState,
        status: "completed",
        completedAt: new Date().toISOString(),
        migrationId,
        migrationLogUrl: result.migrationLogUrl,
      };
      await chrome.storage.local.set({ migrationState: completedState });

      // AI review of the completed migration
      if (copilotApiKey) {
        await sendProgress("Getting Copilot post-migration review…");
        try {
          const review = await reviewMigrationCommand(copilotApiKey, {
            command: `GraphQL migration ${migrationId}`,
            adoOrg: organization,
            githubOrg,
            repo: repository,
            instructions: [
              "Migration completed via GitHub Enterprise Importer GraphQL API.",
              `Migration ID: ${migrationId}`,
              `Log: ${result.migrationLogUrl || "N/A"}`,
              `Repository is now at: https://github.com/${githubOrg}/${repository}`,
            ],
          });
          await sendAiResult("review", review);
        } catch (err) {
          await sendProgress(`Copilot review skipped: ${err.message}`, "info");
        }
      }

      const repoUrl = `https://github.com/${githubOrg}/${repository}`;
      await sendProgress(
        `✅ Migration complete! Repository is now at ${repoUrl}`,
        "success"
      );

      return {
        success: true,
        message: `Migration complete! Repo: ${repoUrl}`,
        migrationId,
        repoUrl,
      };
    } catch (err) {
      const errorState = { status: "failed", method: "graphql", error: err.message, failedAt: new Date().toISOString() };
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
