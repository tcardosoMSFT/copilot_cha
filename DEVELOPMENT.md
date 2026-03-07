# Development Guide

## Quick Start

### 1. Install Dependencies

From the repository root:

```bash
npm install
```

This installs dependencies for all workspaces (migration-core, backend, frontend, electron).

### 2. Development Mode

**Option A: Run all services with one command**

```bash
npm run app:dev
```

This starts:
- Backend daemon on port 3456
- Frontend dev server on port 5173
- Electron window loads http://localhost:5173

**Option B: Run services individually**

```bash
# Terminal 1: Backend
npm run dev --workspace=@ado-migrator/backend

# Terminal 2: Frontend
npm run dev --workspace=@ado-migrator/frontend

# Terminal 3: Electron
npm run start --workspace=@ado-migrator/app
```

### 3. Testing

```bash
# Run backend tests
npm run test --workspace=@ado-migrator/backend

# Run frontend tests
npm run test --workspace=@ado-migrator/frontend

# Run E2E tests (requires built app)
npm run test:e2e
```

## Building for Production

### Build All Components

```bash
npm run app:build
```

This runs:
1. `npm run build` in frontend (creates dist/)
2. `npm run build` in electron (packages with electron-builder)

### Platform-Specific Builds

```bash
# Windows
npm run build:win --workspace=@ado-migrator/app

# macOS
npm run build:mac --workspace=@ado-migrator/app

# Linux
npm run build:linux --workspace=@ado-migrator/app
```

Output locations:
- Windows: `apps/native-migrator/electron/dist/ADO-to-GitHub-Migrator-Setup-1.0.0.exe`
- macOS: `apps/native-migrator/electron/dist/ADO-to-GitHub-Migrator-1.0.0.dmg`
- Linux: `apps/native-migrator/electron/dist/ADO-to-GitHub-Migrator-1.0.0.AppImage`

## Project Structure

```
copilot_cha/
├── packages/
│   └── migration-core/           # Shared library
│       ├── src/
│       │   ├── copilot-client.js    # Copilot SDK wrapper
│       │   ├── github-client.js     # GitHub REST/GraphQL
│       │   ├── migration-engine.js  # Migration orchestration
│       │   ├── assessment.js        # Repository assessment
│       │   └── index.js             # Barrel export
│       └── package.json
│
├── apps/native-migrator/
│   ├── backend/                  # Fastify API server
│   │   ├── src/
│   │   │   ├── server.js            # Main entry point
│   │   │   ├── routes/              # API endpoints
│   │   │   │   ├── migrations.js
│   │   │   │   ├── assessments.js
│   │   │   │   └── status.js
│   │   │   └── services/
│   │   │       └── job-store.js     # In-memory job tracker
│   │   └── package.json
│   │
│   ├── frontend/                 # React GUI
│   │   ├── src/
│   │   │   ├── App.jsx              # Main component
│   │   │   ├── components/          # UI screens
│   │   │   │   ├── ConfigScreen.jsx
│   │   │   │   ├── MigrationDashboard.jsx
│   │   │   │   ├── AssessmentView.jsx
│   │   │   │   └── ActivityLog.jsx
│   │   │   ├── store/
│   │   │   │   └── configStore.js   # Zustand state
│   │   │   └── utils/
│   │   │       ├── api-client.js    # Fetch wrapper
│   │   │       └── electron.js      # Electron detection
│   │   └── package.json
│   │
│   └── electron/                 # Electron wrapper
│       ├── src/
│       │   └── main.js              # Main process (spawns backend)
│       ├── preload.js               # Renderer bridge
│       └── package.json
│
├── extension/                    # Chrome extension (separate)
└── scripts/                      # CLI tool (separate)
```

## Environment Variables

### Backend

- `PORT` - Server port (default: 3456)
- `HOST` - Server host (default: 127.0.0.1)
- `LOG_LEVEL` - Pino log level (default: info)
- `NODE_ENV` - Environment (development/production)

### Frontend

- `VITE_API_URL` - Backend URL (dev only, auto-detected in Electron)

## Debugging

### Backend Logs

Logs are output to console in development mode. In production Electron, check:

```javascript
// Open DevTools in Electron main process
mainWindow.webContents.openDevTools();
```

### Frontend Logs

Open browser DevTools (F12) or Electron DevTools (Help → Toggle Developer Tools).

### Network Requests

In browser mode, API calls are proxied by Vite:
- Frontend: http://localhost:5173
- Backend (proxied): http://localhost:5173/api/* → http://localhost:3456/api/*

In Electron mode, API calls go directly to backend:
- Backend: http://127.0.0.1:3456

## Common Issues

### Port Already in Use

If port 3456 is taken:

```bash
PORT=3457 npm run dev --workspace=@ado-migrator/backend
```

Then update Electron main.js:

```javascript
const BACKEND_PORT = 3457;
```

### Backend Won't Start in Electron

Check that backend path is correct in main.js:

```javascript
const backendPath = isDev
  ? path.join(__dirname, '../../backend/src/server.js')
  : path.join(process.resourcesPath, 'backend/src/server.js');
```

### Frontend Shows Blank Screen

1. Check that backend is running (visit http://localhost:3456/health)
2. Check browser console for errors
3. Verify API client initialization in main.jsx

## Adding New Features

### New Backend Endpoint

1. Create route file in `backend/src/routes/`
2. Register route in `backend/src/server.js`
3. Update frontend API client calls

### New Frontend Screen

1. Create component in `frontend/src/components/`
2. Add tab button in `App.jsx`
3. Add routing logic

### New Assessment Check

1. Update `packages/migration-core/src/assessment.js`
2. Update Copilot prompt with new criteria
3. Test with `createAssessmentIssues(dryRun: true)`

## Release Process

1. Update version in all package.json files
2. Build distributable: `npm run app:build`
3. Test installer on target platform
4. Upload to GitHub Releases
5. Update README with download link
