/**
 * @ado-migrator/migration-core
 * 
 * Shared library for ADO to GitHub migration workflows
 * Provides Copilot integration, GitHub API clients, and migration engines
 */

// Copilot SDK integration
export {
  createCopilotClient,
  askCopilot,
  analyzeMigration,
  reviewMigrationScript,
} from "./copilot-client.js";

// GitHub API clients
export {
  createGitHubClient,
  githubGraphQL,
  getOrgId,
  checkOrgPermissions,
  getFileContent,
  createIssue,
  createMigrationSource,
  startRepositoryMigration,
  getMigrationStatus,
} from "./github-client.js";

// Migration engine
export {
  checkPrerequisites,
  generateMigrationScript,
  buildMigrationCommand,
  buildCLIInstructions,
  pollMigrationStatus,
  parseAdoUrl,
} from "./migration-engine.js";

// Assessment module
export {
  fetchRepoFiles,
  assessRepository,
  createAssessmentIssues,
} from "./assessment.js";
