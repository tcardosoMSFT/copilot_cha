/**
 * Repository assessment module using Copilot SDK
 * 
 * Compares migrated repositories against best practice templates
 * and generates improvement issues
 */

import { askCopilot } from "./copilot-client.js";
import { createGitHubClient, getFileContent, createIssue } from "./github-client.js";

/**
 * Fetch key files from a repository for assessment
 * @param {string} token - GitHub PAT
 * @param {string} owner - Repository owner
 * @param {string} repo - Repository name
 * @param {string[]} [filePaths=['README.md', '.github/workflows', 'CONTRIBUTING.md']] - Files to fetch
 * @returns {Promise<Array<{path: string, content: string|null}>>}
 */
export async function fetchRepoFiles(token, owner, repo, filePaths = ["README.md", ".github/workflows", "CONTRIBUTING.md"]) {
  const client = createGitHubClient(token);
  const files = [];

  for (const path of filePaths) {
    try {
      const content = await getFileContent(client, owner, repo, path);
      files.push({ path, content });
    } catch (error) {
      files.push({ path, content: null, error: error.message });
    }
  }

  return files;
}

/**
 * Assess repository against reference template using Copilot
 * @param {import("@github/copilot-sdk").CopilotClient} copilotClient - Copilot client
 * @param {object} params - Assessment parameters
 * @param {string} params.targetOwner - Target repo owner
 * @param {string} params.targetRepo - Target repo name
 * @param {Array<{path: string, content: string}>} params.targetFiles - Target repo files
 * @param {string} params.referenceOwner - Reference repo owner
 * @param {string} params.referenceRepo - Reference repo name
 * @param {Array<{path: string, content: string}>} params.referenceFiles - Reference repo files
 * @param {number} [params.maxIssues=5] - Maximum number of issues to generate
 * @returns {Promise<{summary: string, issues: Array}>} Assessment results
 */
export async function assessRepository(copilotClient, {
  targetOwner,
  targetRepo,
  targetFiles,
  referenceOwner,
  referenceRepo,
  referenceFiles,
  maxIssues = 5,
}) {
  const systemPrompt = `You are a GitHub repository assessment expert. Compare repositories against best practice templates and identify areas for improvement. Return your response in JSON format.`;

  // Build file summaries
  const targetSummary = targetFiles
    .filter(f => f.content)
    .map(f => `**${f.path}**:\n${f.content.slice(0, 1000)}${f.content.length > 1000 ? '...' : ''}`)
    .join("\n\n");

  const referenceSummary = referenceFiles
    .filter(f => f.content)
    .map(f => `**${f.path}**:\n${f.content.slice(0, 1000)}${f.content.length > 1000 ? '...' : ''}`)
    .join("\n\n");

  const userPrompt = `
Compare the target repository "${targetOwner}/${targetRepo}" against the reference best practice repository "${referenceOwner}/${referenceRepo}".

TARGET REPOSITORY FILES:
${targetSummary}

REFERENCE REPOSITORY FILES:
${referenceSummary}

Identify up to ${maxIssues} critical improvements needed. For each improvement, provide:
1. A clear, actionable title
2. A detailed description (2-3 sentences)
3. Severity level (high, medium, low)
4. List of files that need changes
5. Optional sub-tasks (if the improvement requires multiple steps)

Return your response as a JSON object with this structure:
{
  "summary": "Brief overall assessment (2-3 sentences)",
  "issues": [
    {
      "title": "Issue title",
      "description": "Detailed description",
      "severity": "high|medium|low",
      "files": ["file1.md", "file2.yml"],
      "subTasks": ["Task 1", "Task 2"]
    }
  ]
}

Focus on: documentation quality, CI/CD setup, contribution guidelines, security policies, and GitHub-specific features.`;

  const response = await askCopilot(copilotClient, systemPrompt, userPrompt);

  // Parse JSON response
  try {
    // Extract JSON from markdown code blocks if present
    let jsonText = response;
    const jsonMatch = response.match(/```(?:json)?\s*(\{[\s\S]*\})\s*```/);
    if (jsonMatch) {
      jsonText = jsonMatch[1];
    }

    const result = JSON.parse(jsonText);
    
    // Enforce max issues limit
    if (result.issues && result.issues.length > maxIssues) {
      result.issues = result.issues.slice(0, maxIssues);
    }

    return result;
  } catch (parseError) {
    // Fallback if JSON parsing fails
    return {
      summary: "Assessment completed but response format was invalid.",
      issues: [{
        title: "Review assessment manually",
        description: "The AI assessment didn't return valid JSON. Raw response:\n\n" + response,
        severity: "medium",
        files: [],
        subTasks: [],
      }],
    };
  }
}

/**
 * Create GitHub issues from assessment results
 * @param {string} token - GitHub PAT
 * @param {object} params - Issue creation parameters
 * @param {string} params.owner - Repository owner
 * @param {string} params.repo - Repository name
 * @param {Array} params.issues - Issues to create
 * @param {boolean} [params.dryRun=false] - If true, don't actually create issues
 * @param {boolean} [params.createParent=true] - Create a parent tracking issue
 * @param {function} [params.onProgress] - Progress callback
 * @returns {Promise<Array<{number: number, html_url: string}>>} Created issues
 */
export async function createAssessmentIssues(token, {
  owner,
  repo,
  issues,
  dryRun = false,
  createParent = true,
  onProgress,
}) {
  const client = createGitHubClient(token);
  const createdIssues = [];

  if (dryRun) {
    if (onProgress) {
      onProgress({ stage: "issues", status: "info", message: "Dry run - no issues will be created" });
    }
    return issues.map((issue, idx) => ({
      number: idx + 1,
      html_url: `https://github.com/${owner}/${repo}/issues/${idx + 1}`,
      title: issue.title,
      dryRun: true,
    }));
  }

  // Create individual issues
  for (const issue of issues) {
    if (onProgress) {
      onProgress({ 
        stage: "issues", 
        status: "info", 
        message: `Creating issue: ${issue.title}` 
      });
    }

    const severity = issue.severity || issue.priority || "medium";
    const category = issue.category || "general";
    const files = issue.files || [];

    const bodyParts = [issue.description, ""];
    bodyParts.push(`**Priority**: ${severity}`);
    bodyParts.push(`**Category**: ${category}`);

    if (files.length > 0) {
      bodyParts.push("", "**Files to modify**:");
      bodyParts.push(...files.map(f => `- \`${f}\``));
    }

    if (issue.subTasks && issue.subTasks.length > 0) {
      bodyParts.push("", "**Sub-tasks**:");
      bodyParts.push(...issue.subTasks.map(t => `- [ ] ${t}`));
    }

    bodyParts.push("", "---", "*This issue was automatically generated by the ADO to GitHub migration assessment tool.*");

    const body = bodyParts.join("\n");

    const created = await createIssue(client, {
      owner,
      repo,
      title: issue.title,
      body,
      labels: ["assessment", `priority:${severity}`, category],
    });

    createdIssues.push(created);
  }

  // Create parent tracking issue if requested
  if (createParent && createdIssues.length > 0) {
    if (onProgress) {
      onProgress({ 
        stage: "issues", 
        status: "info", 
        message: "Creating parent tracking issue" 
      });
    }

    const parentBody = `This issue tracks the repository assessment findings from the ADO to GitHub migration.

## Assessment Issues

${createdIssues.map(issue => `- [ ] #${issue.number} ${issue.title || ''}`).join('\n')}

## Summary

Review and address each of the issues above to align this repository with GitHub best practices.

---
*This tracking issue was automatically generated by the ADO to GitHub migration assessment tool.*`;

    const parentIssue = await createIssue(client, {
      owner,
      repo,
      title: "📋 Post-Migration Assessment Findings",
      body: parentBody,
      labels: ["assessment", "tracking"],
    });

    createdIssues.unshift(parentIssue);
  }

  return createdIssues;
}
