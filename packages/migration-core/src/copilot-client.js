/**
 * Shared Copilot SDK client for migration workflows
 * 
 * Provides a unified interface for interacting with GitHub Copilot SDK
 * across CLI, browser extension, and native app.
 * 
 * Uses lazy import to avoid blocking server startup when SDK has
 * ESM resolution issues.
 * 
 * SDK lifecycle: client.start() → client.createSession() → session.sendAndWait() → session.destroy() → client.stop()
 */

let CopilotClient;

async function loadSDK() {
  if (!CopilotClient) {
    const sdk = await import("@github/copilot-sdk");
    CopilotClient = sdk.CopilotClient;
  }
  return CopilotClient;
}

/**
 * Create and start a CopilotClient instance
 * @param {string} [githubToken] - GitHub PAT for authentication
 * @returns {Promise<object>} Started CopilotClient
 */
export async function createCopilotClient(githubToken) {
  const Client = await loadSDK();
  const client = new Client({
    ...(githubToken ? { env: { ...process.env, GITHUB_TOKEN: githubToken } } : {}),
    autoStart: false,
  });
  await client.start();
  return client;
}

/**
 * Send a prompt to Copilot and get a response
 * @param {object} client - Started CopilotClient instance
 * @param {string} systemPrompt - System instructions
 * @param {string} userPrompt - User query
 * @param {string} [model='gpt-4.1'] - Model to use
 * @returns {Promise<string>} Assistant response
 */
export async function askCopilot(client, systemPrompt, userPrompt, model = "gpt-4.1") {
  const session = await client.createSession({
    model,
    systemMessage: {
      mode: "append",
      content: systemPrompt,
    },
  });

  try {
    const response = await session.sendAndWait({ prompt: userPrompt }, 60000);
    return response?.data?.content || "";
  } finally {
    await session.destroy();
  }
}

/**
 * Analyze a planned migration and provide recommendations
 * @param {CopilotClient} client - Copilot client instance
 * @param {object} params - Migration parameters
 * @param {string} params.adoOrg - Azure DevOps organization
 * @param {string} params.githubOrg - Target GitHub organization
 * @param {string} [params.repo] - Specific repository (optional)
 * @returns {Promise<string>} Analysis text
 */
export async function analyzeMigration(client, { adoOrg, githubOrg, repo }) {
  const systemPrompt = "You are a DevOps migration expert. You help teams migrate repositories from Azure DevOps to GitHub. Be concise and actionable.";

  const userPrompt = `
I am migrating ${repo ? `repository "${repo}"` : "all repositories"} from Azure DevOps organization "${adoOrg}" to GitHub organization "${githubOrg}" using the gh ado2gh tool.

Please provide:
1. **Migration Considerations** – key things to check before starting (CI/CD pipelines, branch policies, PR history, permissions, packages, etc.)
2. **Pre-Migration Checklist** – a numbered checklist of steps to complete before running the migration script.
3. **Risk Areas** – potential issues and how to mitigate them.

Keep it concise.`;

  return askCopilot(client, systemPrompt, userPrompt);
}

/**
 * Review a generated migration script or command
 * @param {CopilotClient} client - Copilot client instance
 * @param {object} params - Review parameters
 * @param {string} params.scriptContent - Script or command to review
 * @param {string} params.adoOrg - Source ADO org
 * @param {string} params.githubOrg - Target GitHub org
 * @param {string} [params.repo] - Repository name
 * @returns {Promise<string>} Review text
 */
export async function reviewMigrationScript(client, { scriptContent, adoOrg, githubOrg, repo }) {
  const systemPrompt = "You are a DevOps migration expert reviewing an auto-generated migration script produced by gh ado2gh. Point out potential issues and recommend improvements. Be concise.";

  const userPrompt = `
Review the following migration script and provide:
1. **Summary** – what the script does at a high level.
2. **Potential Issues** – anything that could go wrong.
3. **Recommendations** – changes or additional steps to improve reliability.
4. **Post-Migration Steps** – what to do after the script runs successfully.

Migration details:
- Source: Azure DevOps org "${adoOrg}"${repo ? `, repo "${repo}"` : ""}
- Destination: GitHub org "${githubOrg}"

\`\`\`bash
${scriptContent}
\`\`\``;

  return askCopilot(client, systemPrompt, userPrompt);
}
