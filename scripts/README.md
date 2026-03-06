# ADO → GitHub Migration Script

AI-assisted migration from Azure DevOps to GitHub using `gh ado2gh` and the GitHub Copilot SDK.

## Prerequisites

| Tool | Install |
|------|---------|
| **Node.js** ≥ 18 | <https://nodejs.org> |
| **GitHub CLI** (`gh`) | <https://cli.github.com> |
| **ado2gh extension** | `gh extension install github/gh-ado2gh` |

## Setup

```bash
cd scripts
npm install
```

Set environment variables (or pass as CLI flags):

```bash
export ADO_PAT="your-azure-devops-pat"
export GH_PAT="your-github-pat"
export ANTHROPIC_API_KEY="your-api-key"   # for Copilot SDK AI features
```

## Usage

```bash
# Migrate an entire org
npm run migrate -- --ado-org MyAdoOrg --github-org MyGitHubOrg

# Migrate a single repo
npm run migrate -- --ado-org MyAdoOrg --github-org MyGitHubOrg --repo my-repo

# Pass PATs inline
npm run migrate -- \
  --ado-org MyAdoOrg \
  --github-org MyGitHubOrg \
  --ado-pat "$ADO_PAT" \
  --github-pat "$GH_PAT"
```

## What It Does

1. **Validates** that `gh` CLI and `ado2gh` extension are installed.
2. **AI Analysis** – uses the Copilot SDK to provide migration considerations and a pre-migration checklist.
3. **Generates** a migration script via `gh ado2gh generate-script`.
4. **AI Review** – uses the Copilot SDK to review the generated script and suggest improvements.
5. **Displays** a summary with next steps.

## Programmatic Use

The script exports its core functions for use by other modules (e.g., a Chrome extension background worker):

```js
import { migrate, checkPrerequisites, analyzeMigration, generateMigrationScript, reviewGeneratedScript } from "./migrate.js";

await migrate({ adoOrg: "src", githubOrg: "dest", repo: "my-repo" });
```

## License

MIT
