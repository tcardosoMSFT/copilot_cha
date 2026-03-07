# ADO to GitHub Migration - Native App

Electron-based desktop application for migrating repositories from Azure DevOps to GitHub with AI-powered assistance.

## Features

- 🖥️ **Native Desktop App** - Runs on Windows, macOS, and Linux
- 🚀 **GraphQL & CLI Modes** - Direct GitHub Enterprise Importer or gh ado2gh commands
- 🤖 **AI Analysis** - Copilot-powered migration recommendations
- 📊 **Repository Assessment** - Compare against GitHub best practices
- 🔐 **Secure Storage** - OS-level credential encryption
- 📝 **Real-time Logs** - Live migration progress tracking
- 🌐 **Self-contained** - Backend daemon runs inside the app

## Installation

### From Release

Download the latest release for your platform:
- **Windows**: `ADO-to-GitHub-Migrator-Setup-1.0.0.exe`
- **macOS**: `ADO-to-GitHub-Migrator-1.0.0.dmg`
- **Linux**: `ADO-to-GitHub-Migrator-1.0.0.AppImage`

### From Source

```bash
# Install dependencies (from monorepo root)
npm install

# Build frontend
npm run build --workspace=@ado-migrator/frontend

# Start Electron app in dev mode
npm run start --workspace=@ado-migrator/app

# Build distributable
npm run build --workspace=@ado-migrator/app
```

## Development

### Prerequisites

- Node.js ≥ 18
- npm ≥ 9

### Running in Development

```bash
# Terminal 1: Start backend
npm run dev --workspace=@ado-migrator/backend

# Terminal 2: Start frontend dev server
npm run dev --workspace=@ado-migrator/frontend

# Terminal 3: Start Electron
npm run start --workspace=@ado-migrator/app
```

### Building for Distribution

```bash
# Build all platforms
npm run build --workspace=@ado-migrator/app

# Build specific platform
npm run build:win --workspace=@ado-migrator/app
npm run build:mac --workspace=@ado-migrator/app
npm run build:linux --workspace=@ado-migrator/app
```

## Architecture

```
electron/
├── src/
│   └── main.js          # Electron main process (launches backend + window)
├── preload.js           # IPC bridge between main and renderer
└── package.json         # Electron + electron-builder config

backend/
├── src/
│   ├── server.js        # Fastify API server
│   ├── routes/          # API endpoints (migrations, assessments)
│   └── services/        # Job store, logging
└── package.json

frontend/
├── src/
│   ├── App.jsx          # React root component
│   ├── components/      # UI components
│   └── store/           # Zustand state management
└── package.json         # Vite + React config
```

## System Tray

The app runs in the system tray when the window is closed. Right-click the tray icon for:
- **Show App** - Restore the window
- **Backend Status** - Check if the API is running
- **Quit** - Stop the app and backend daemon

## Credentials

PATs are stored using OS-level secure storage:
- **Windows**: DPAPI (Data Protection API)
- **macOS**: Keychain
- **Linux**: libsecret

## Troubleshooting

### Backend won't start

Check logs in the Electron console (Help → Toggle Developer Tools).

### Cannot connect to backend

Ensure port 3456 is not in use by another application. Set custom port:

```bash
PORT=3457 npm run start --workspace=@ado-migrator/app
```

### Frontend can't reach API

In production builds, the frontend is served from `file://` and proxies API calls. Make sure the backend is running.

## License

MIT
