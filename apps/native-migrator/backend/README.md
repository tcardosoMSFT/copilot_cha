# ADO Migration Backend

Node.js backend daemon providing REST and WebSocket APIs for ADO to GitHub migrations with Copilot SDK integration.

## Features

- **Migration API** - Start CLI or GraphQL-based migrations
- **Assessment API** - Compare repos against best practice templates
- **Real-time Updates** - WebSocket streaming of job progress
- **Job Management** - Track multiple concurrent migrations
- **Copilot Integration** - AI-powered analysis and recommendations

## API Endpoints

### Migrations

- `POST /api/migrations` - Start a new migration
- `GET /api/migrations/:jobId` - Get migration status
- `GET /api/migrations` - List all migrations

### Assessments

- `POST /api/assessments` - Start a repository assessment
- `GET /api/assessments/:jobId` - Get assessment status
- `GET /api/assessments` - List all assessments

### Status

- `GET /api/status/jobs` - List all jobs
- `GET /api/status/jobs/:jobId` - Get job details
- `GET /api/status/prerequisites` - Check CLI prerequisites
- `WS /api/status/ws` - WebSocket for real-time updates

## Development

```bash
# Install dependencies (from monorepo root)
npm install

# Start dev server (with auto-reload)
npm run dev --workspace=@ado-migrator/backend

# Start production server
npm run start --workspace=@ado-migrator/backend
```

The server runs on `http://127.0.0.1:3456` by default.

## Environment Variables

- `PORT` - Server port (default: 3456)
- `HOST` - Server host (default: 127.0.0.1)
- `LOG_LEVEL` - Logging level (default: info)

## Example Usage

### Start a GraphQL Migration

```bash
curl -X POST http://127.0.0.1:3456/api/migrations \
  -H "Content-Type: application/json" \
  -d '{
    "method": "graphql",
    "adoOrg": "myorg",
    "adoProject": "myproject",
    "adoRepo": "myrepo",
    "githubOrg": "mygithuborg",
    "adoPat": "***",
    "githubPat": "***"
  }'
```

### Run an Assessment

```bash
curl -X POST http://127.0.0.1:3456/api/assessments \
  -H "Content-Type: application/json" \
  -d '{
    "targetOwner": "myorg",
    "targetRepo": "myrepo",
    "githubPat": "***",
    "referenceRepo": "DevExpGbb/GitHubAssessment",
    "maxIssues": 5,
    "createIssues": true
  }'
```

### WebSocket Connection

```javascript
const ws = new WebSocket('ws://127.0.0.1:3456/api/status/ws');

ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.type === 'job-update') {
    console.log('Job updated:', data.job);
  }
};
```

## Building

```bash
# Build standalone executable
npm run build --workspace=@ado-migrator/backend

# Output: dist/native-migrator-{platform}
```
