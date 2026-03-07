# ADO to GitHub Migration Toolkit

A complete toolkit for migrating Azure DevOps repositories to GitHub with AI-powered assistance. Available as a **Chrome Extension**, **CLI tool**, and **Native Desktop App**.

## 📦 What's Included

### 🖥️ Native Desktop App (NEW)
Cross-platform Electron app with:
- Full-featured GUI for batch migrations and assessments
- Real-time migration progress tracking
- Repository assessment against GitHub best practices
- AI-powered analysis via GitHub Copilot SDK
- Secure PAT storage using OS-level encryption
- System tray integration for background operation

### 🧩 Browser Extension
Chromium extension that adds a button to ADO repo pages:
- One-click migration directly from Azure DevOps
- In-page toast notifications
- GraphQL or CLI migration modes
- Optional AI-assisted pre/post-migration review

### 💻 CLI Tool
Command-line migration with Copilot integration:
- Wraps `gh ado2gh` with AI recommendations
- Pre-migration analysis and risk assessment
- Post-migration script review
- Batch migration support

## 🚀 Quick Start

### Native App (Recommended for batch migrations)

```bash
# Install dependencies
npm install

# Run in development
npm run app:dev

# Build for your platform
npm run app:build
```

Then launch the app, configure PATs in the Settings tab, and start migrating.

### Browser Extension (Best for single repos)

1. Load `extension/` folder in [Chrome Extensions](chrome://extensions)
2. Navigate to any ADO repo page
3. Click "🚀 Move Repo to GitHub" button

### CLI (Best for automation)

```bash
# Install CLI dependencies
npm install --workspace=scripts

# Run migration
node scripts/migrate.js --ado-org myorg --ado-project myproject --ado-repo myrepo --github-org dest-org
```

## 📊 Features Comparison

| Feature | Native App | Extension | CLI |
|---------|-----------|-----------|-----|
| Batch Migrations | ✅ | ❌ | ⚠️ Manual |
| Repository Assessment | ✅ | ❌ | ❌ |
| Auto-create Issues | ✅ | ❌ | ❌ |
| Real-time Progress | ✅ | ✅ | ⚠️ Terminal |
| AI Analysis (Copilot) | ✅ | ✅ | ✅ |
| Secure Credential Storage | ✅ OS Keychain | ⚠️ LocalStorage | ⚠️ Env Vars |
| System Tray | ✅ | ❌ | ❌ |
| No Installation | ❌ | ✅ | ✅ |

## 🏗️ Architecture

This is a **monorepo** with shared code:

```
copilot_cha/
├── packages/
│   └── migration-core/        # Shared library (Copilot + GitHub APIs)
├── apps/
│   └── native-migrator/       # Native desktop app
│       ├── backend/           # Fastify API server
│       ├── frontend/          # React GUI
│       └── electron/          # Electron wrapper
├── extension/                 # Chrome extension (Manifest V3)
└── scripts/                   # CLI tool
```

**Shared `migration-core` library** provides:
- Copilot SDK client (`copilot-client.js`)
- GitHub REST/GraphQL APIs (`github-client.js`)
- Migration orchestration (`migration-engine.js`)
- Repository assessment (`assessment.js`)

All three apps use this library to avoid code duplication.

## Prerequisites

- **Chromium-based browser** — [Google Chrome](https://www.google.com/chrome/) or [Microsoft Edge](https://www.microsoft.com/edge) (latest stable)
- **Azure DevOps PAT** with these scopes:
  - Code: Read
  - Identity: Read
  - Project and Team: Read
  - Work Items: Read
- **GitHub PAT** (classic) with scopes: `admin:org`, `repo`, `workflow`
- **GitHub Enterprise Cloud** organization (required for GraphQL Direct mode)
- *(Optional)* A **GitHub Copilot subscription** or GitHub Models access for AI-assisted analysis

> **For CLI mode only**, you also need:
> - [GitHub CLI](https://cli.github.com/) (`gh`)
> - [ado2gh extension](https://github.com/github/gh-ado2gh): `gh extension install github/gh-ado2gh`

## Installation

1. **Clone the repository:**

   ```bash
   git clone https://github.com/tcardosoMSFT/copilot_cha.git
   cd copilot_cha
   ```

2. **Install test dependencies:**

   ```bash
   npm install
   ```

3. **Load the extension in Chrome or Edge:**

   - Open `chrome://extensions/` (Chrome) or `edge://extensions/` (Edge)
   - Enable **Developer mode** (toggle in top-right)
   - Click **Load unpacked** and select the `extension/` folder

## Usage

### Quick Start — In-Page Button

1. Navigate to any Azure DevOps repository page (e.g. `https://dev.azure.com/myorg/myproject/_git/myrepo`)
2. Click the **🚀 Move Repo to GitHub** button that appears in the page header
3. If settings are not configured yet, a settings panel opens automatically — fill in:
   - **GitHub Organization** — the target org where the repo will be migrated
   - **GitHub PAT** — your GitHub personal access token
   - **Azure DevOps PAT** — your ADO personal access token
   - **Copilot API Key** *(optional)* — enables AI analysis and review
4. Click **Save Settings**, then click the button again
5. The migration starts and progress toasts appear on the page

### Using the Popup

Click the extension icon in the Chrome/Edge toolbar to open the settings popup:

1. **Current Repository** — shows the detected ADO org/project/repo from the current page
2. **Settings** — fill in GitHub Org, GitHub PAT, ADO PAT, and optionally the Copilot API Key
3. **Migration Method** — choose between:
   - **⚡ GraphQL Direct** — runs the migration server-side via GitHub API (recommended)
   - **🖥️ CLI Command** — generates a shell command to run via `gh ado2gh`
4. Click **Move Now** to start

### Migration Methods

#### ⚡ GraphQL Direct (recommended)

Calls the GitHub Enterprise Importer API directly from the browser:

1. Resolves the GitHub org and checks permissions
2. Creates an Azure DevOps migration source
3. Starts the repository migration
4. Polls status until complete (up to 30 minutes)
5. Shows the migrated repo URL on success

**Requirements:** GitHub Enterprise Cloud org + Organization Owner role.

#### 🖥️ CLI Command

Generates a migration command for local execution:

```bash
gh ado2gh generate-script --ado-org <SOURCE> --github-org <DEST> --output migrate-<repo>.sh
```

You then run the generated script locally with the `gh` CLI.

### AI-Assisted Migration (Copilot SDK)

When a **GitHub PAT** with access to GitHub Models is configured, the extension calls the GitHub Models API to provide:

- **🤖 Migration Analysis** — considerations, pre-migration checklist, and risk areas
- **🤖 Script/Migration Review** — summary, potential issues, recommendations, and post-migration steps

The AI results appear in the popup and as toast notifications on the page.

### Standalone Migration Script

For batch/automated migrations, use the standalone script in `scripts/`:

```bash
cd scripts
npm install
node migrate.js --ado-org SOURCE --github-org DEST --repo REPO
```

See [scripts/README.md](scripts/README.md) for details.

## Testing

End-to-end tests are written with [Playwright](https://playwright.dev/):

```bash
# Run all tests
npm test

# Run in headed mode (visible browser)
npm run test:headed

# Run in debug mode
npm run test:debug
```

## Project Structure

```
copilot_cha/
├── extension/              # Chrome/Edge extension source (Manifest V3)
│   ├── manifest.json       # Extension manifest (MV3)
│   ├── background.js       # Service worker — migration logic, GraphQL, Copilot SDK
│   ├── content.js          # Content script — injects button on ADO pages
│   ├── popup.html          # Popup UI
│   ├── popup.js            # Popup logic
│   ├── styles.css          # Styles for injected button and toasts
│   └── icons/              # Extension icons
├── scripts/                # Standalone migration script
│   ├── migrate.js          # CLI migration with AI-assisted guidance
│   ├── package.json        # Script dependencies (Copilot SDK, etc.)
│   └── README.md           # Script documentation
├── tests/                  # Playwright E2E tests
│   ├── extension.spec.js   # Test suite
│   ├── mock-ado-page.html  # Mock ADO page for testing
│   └── playwright.config.js
├── package.json            # Root package config & test scripts
└── README.md               # This file
```

## Configuration

### Extension Settings (via Popup)

| Field | Description | Required |
|---|---|---|
| **GitHub Organization** | Target GitHub org for migration | Yes |
| **GitHub PAT** | GitHub personal access token (`admin:org`, `repo`, `workflow`) — also enables AI analysis | Yes |
| **Azure DevOps PAT** | ADO personal access token (Code, Identity, Project, Work Items: Read) | Yes |
| **Migration Method** | `GraphQL Direct` or `CLI Command` | Yes (default: CLI) |

### Environment Variables (for standalone script)

| Variable | Description |
|---|---|
| `ADO_PAT` | Azure DevOps Personal Access Token |
| `GH_PAT` | GitHub Personal Access Token (also used for Copilot SDK auth) |

> **Security:** Never commit PATs to source control. Use environment variables or a `.env` file (add `.env` to `.gitignore`).
