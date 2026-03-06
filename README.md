# ADO to GitHub Chrome Extension

A Chrome extension that streamlines migrating Azure DevOps repositories to GitHub using the `ado2gh` CLI extension.

## Features

- Browse and select Azure DevOps repositories directly from Chrome
- One-click migration of repos from Azure DevOps to GitHub
- Configurable source (ADO) and target (GitHub) organizations
- Integration with the official GitHub `ado2gh` CLI migration tool
- Standalone migration script for batch/automated workflows

## Prerequisites

- **Node.js** (v18 or later)
- **Google Chrome** (latest stable)
- **GitHub CLI** (`gh`) — [Install](https://cli.github.com/)
- **ado2gh extension** — Install via `gh extension install github/gh-ado2gh`
- **Azure DevOps PAT** with read access to repos
- **GitHub PAT** with `repo` and `admin:org` scopes

## Installation

1. **Clone the repository:**

   ```bash
   git clone <repo-url>
   cd copilot_cha
   ```

2. **Install dependencies:**

   ```bash
   npm install
   ```

3. **Load the extension in Chrome:**

   - Open `chrome://extensions/`
   - Enable **Developer mode** (toggle in the top-right)
   - Click **Load unpacked** and select the `extension/` directory

## Usage

### Chrome Extension

1. Navigate to your Azure DevOps project in Chrome.
2. Click the extension icon in the toolbar.
3. Select the repositories you want to migrate.
4. Configure the target GitHub organization and any options.
5. Click **Migrate** to start the migration process.

### Migration Script

Run the standalone migration script directly:

```bash
npm run migrate
```

The script uses the `ado2gh` CLI under the hood. Ensure your PATs are configured before running (see [Configuration](#configuration)).

## Testing

End-to-end tests are written with [Playwright](https://playwright.dev/).

```bash
# Run all tests
npm test

# Run tests in headed mode (visible browser)
npm run test:headed

# Run tests in debug mode
npm run test:debug
```

## Project Structure

```
copilot_cha/
├── extension/          # Chrome extension source (manifest, popup, background)
├── scripts/            # Migration helper scripts
│   └── migrate.js      # Standalone migration script
├── tests/              # Playwright end-to-end tests
├── package.json        # Root package config & scripts
├── playwright.config.js# Playwright configuration (if present)
└── README.md           # This file
```

## Configuration

The extension and migration script require Personal Access Tokens (PATs) for authentication.

| Variable | Description |
|---|---|
| `ADO_PAT` | Azure DevOps Personal Access Token (read access to repos) |
| `GH_PAT` | GitHub Personal Access Token (`repo`, `admin:org` scopes) |
| `ADO_ORG` | Azure DevOps organization name |
| `GITHUB_ORG` | Target GitHub organization name |

You can set these as environment variables or configure them through the extension's options page.

```bash
export ADO_PAT="your-ado-pat"
export GH_PAT="your-github-pat"
export ADO_ORG="your-ado-org"
export GITHUB_ORG="your-github-org"
```

> **Security:** Never commit PATs to source control. Use environment variables or a `.env` file (add `.env` to `.gitignore`).
