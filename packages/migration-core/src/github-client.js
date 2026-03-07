/**
 * GitHub API client for migration workflows
 * 
 * Provides unified access to GitHub REST and GraphQL APIs
 */

import { Octokit } from "@octokit/rest";

const GITHUB_GRAPHQL_URL = "https://api.github.com/graphql";

/**
 * Create an Octokit REST client
 * @param {string} token - GitHub PAT
 * @returns {Octokit}
 */
export function createGitHubClient(token) {
  return new Octokit({ auth: token });
}

/**
 * Execute a GitHub GraphQL query/mutation
 * @param {string} token - GitHub PAT
 * @param {string} query - GraphQL query string
 * @param {object} [variables={}] - Query variables
 * @returns {Promise<any>} GraphQL response data
 */
export async function githubGraphQL(token, query, variables = {}) {
  const res = await fetch(GITHUB_GRAPHQL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `bearer ${token}`,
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
}

/**
 * Get organization node ID
 * @param {string} token - GitHub PAT
 * @param {string} orgLogin - Organization login
 * @returns {Promise<string>} Organization node ID
 */
export async function getOrgId(token, orgLogin) {
  const query = `query($login: String!) {
    organization(login: $login) { id }
  }`;
  const data = await githubGraphQL(token, query, { login: orgLogin });
  if (!data.organization) {
    throw new Error(`GitHub organization "${orgLogin}" not found.`);
  }
  return data.organization.id;
}

/**
 * Check if user has admin permissions on an organization
 * @param {string} token - GitHub PAT
 * @param {string} orgLogin - Organization login
 * @returns {Promise<{login: string, canAdmin: boolean}>}
 */
export async function checkOrgPermissions(token, orgLogin) {
  const query = `query($org: String!) {
    viewer { login }
    organization(login: $org) {
      viewerCanAdminister
    }
  }`;
  const data = await githubGraphQL(token, query, { org: orgLogin });

  const login = data.viewer?.login;
  if (!login) {
    throw new Error("Invalid GitHub PAT — could not authenticate.");
  }

  const canAdmin = data.organization?.viewerCanAdminister || false;
  return { login, canAdmin };
}

/**
 * Fetch file contents from a repository
 * @param {Octokit} client - Octokit client
 * @param {string} owner - Repository owner
 * @param {string} repo - Repository name
 * @param {string} path - File path
 * @param {string} [ref='main'] - Git ref
 * @returns {Promise<string|null>} File content or null if not found
 */
export async function getFileContent(client, owner, repo, path, ref = "main") {
  try {
    const { data } = await client.repos.getContent({
      owner,
      repo,
      path,
      ref,
    });
    
    if (data.type === "file" && data.content) {
      return Buffer.from(data.content, "base64").toString("utf-8");
    }
    return null;
  } catch (error) {
    if (error.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * Create a GitHub issue
 * @param {Octokit} client - Octokit client
 * @param {object} params - Issue parameters
 * @param {string} params.owner - Repository owner
 * @param {string} params.repo - Repository name
 * @param {string} params.title - Issue title
 * @param {string} params.body - Issue body (markdown)
 * @param {string[]} [params.labels=[]] - Issue labels
 * @returns {Promise<{number: number, html_url: string}>} Created issue
 */
export async function createIssue(client, { owner, repo, title, body, labels = [] }) {
  const { data } = await client.issues.create({
    owner,
    repo,
    title,
    body,
    labels,
  });
  return {
    number: data.number,
    html_url: data.html_url,
    title: data.title,
  };
}

/**
 * Create a migration source for Azure DevOps
 * @param {string} token - GitHub PAT
 * @param {string} ownerId - Organization node ID
 * @returns {Promise<string>} Migration source ID
 */
export async function createMigrationSource(token, ownerId) {
  const mutation = `mutation($input: CreateMigrationSourceInput!) {
    createMigrationSource(input: $input) {
      migrationSource { id name }
    }
  }`;
  
  try {
    const data = await githubGraphQL(token, mutation, {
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
}

/**
 * Start a repository migration via GitHub Enterprise Importer
 * @param {string} token - GitHub PAT
 * @param {object} params - Migration parameters
 * @param {string} params.sourceId - Migration source ID
 * @param {string} params.ownerId - Target org node ID
 * @param {string} params.adoOrg - ADO organization
 * @param {string} params.adoProject - ADO project
 * @param {string} params.repoName - Repository name
 * @param {string} params.adoPat - ADO PAT
 * @returns {Promise<object>} Migration object
 */
export async function startRepositoryMigration(token, { sourceId, ownerId, adoOrg, adoProject, repoName, adoPat }) {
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
  
  const data = await githubGraphQL(token, mutation, {
    input: {
      sourceId,
      ownerId,
      repositoryName: repoName,
      sourceRepositoryUrl,
      accessToken: adoPat,
      githubPat: token,
      continueOnError: true,
    },
  });
  
  return data.startRepositoryMigration.repositoryMigration;
}

/**
 * Get migration status
 * @param {string} token - GitHub PAT
 * @param {string} migrationId - Migration node ID
 * @returns {Promise<object>} Migration status
 */
export async function getMigrationStatus(token, migrationId) {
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
  
  const data = await githubGraphQL(token, query, { id: migrationId });
  return data.node;
}
