const { test, expect } = require('@playwright/test');

/**
 * Native App E2E Tests
 * 
 * Sample case: https://dev.azure.com/tcardosoorg/myshuttle/_git/newone
 *   → adoOrg: tcardosoorg
 *   → adoProject: myshuttle
 *   → adoRepo: newone
 */

const BASE_URL = 'http://localhost:5173';
const API_URL = 'http://127.0.0.1:3456';

// Parsed from https://dev.azure.com/tcardosoorg/myshuttle/_git/newone
const SAMPLE = {
  adoOrg: 'tcardosoorg',
  adoProject: 'myshuttle',
  adoRepo: 'newone',
};

// Zustand persist storage key (from configStore.js)
const STORE_KEY = 'ado-migration-config';

function makeStorePayload(overrides = {}) {
  return JSON.stringify({
    state: {
      githubOrg: 'migratedtcardoso',
      githubPat: 'ghp_test123',
      adoPat: 'ado_test456',
      migrationMethod: 'cli',
      ...overrides,
    },
    version: 0,
  });
}

test.describe('Native App - Configuration', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BASE_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('App loads and shows config screen', async ({ page }) => {
    await page.goto(BASE_URL);
    await expect(page.locator('h1')).toContainText('ADO to GitHub Migration');
    await expect(page.locator('h2').first()).toContainText('Configuration');
  });

  test('Tab navigation is visible', async ({ page }) => {
    await page.goto(BASE_URL);
    await expect(page.getByRole('button', { name: /Configuration/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Migrations/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Assessments/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Activity/i })).toBeVisible();
  });

  test('Save settings and enable other tabs', async ({ page }) => {
    await page.goto(BASE_URL);
    
    // Fill in config - use placeholder selectors
    // Config screen has unique placeholders: 'myorg', 'ghp_xxxxxxxxxxxx', 'xxxxxxxxxxxx'
    await page.getByPlaceholder('myorg').fill('migratedtcardoso');
    await page.getByPlaceholder('ghp_xxxxxxxxxxxx').fill('ghp_test123');
    // ADO PAT placeholder is a substring of GitHub PAT placeholder, so use exact
    await page.locator('input[placeholder="xxxxxxxxxxxx"]').fill('ado_test456');
    
    // Select CLI method
    await page.getByText('CLI Command').click();
    
    // Save
    await page.getByRole('button', { name: 'Save Settings' }).click();
    await expect(page.getByText('Saved')).toBeVisible();
    
    // Navigate to Migrations tab
    await page.getByRole('button', { name: /Migrations/i }).click();
    await expect(page.getByText('Start New Migration')).toBeVisible();
  });
});

test.describe('Native App - Migration Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BASE_URL);
    await page.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify({
        state: {
          githubOrg: 'migratedtcardoso',
          githubPat: 'ghp_test123',
          adoPat: 'ado_test456',
          migrationMethod: 'cli',
        },
        version: 0,
      }));
    }, STORE_KEY);
    await page.reload();
  });

  test('Migration form renders with correct fields', async ({ page }) => {
    await page.getByRole('button', { name: /Migrations/i }).click();
    
    await expect(page.getByText('Start New Migration')).toBeVisible();
    await expect(page.getByPlaceholder('myorg')).toBeVisible();
    await expect(page.getByPlaceholder('myproject')).toBeVisible();
    await expect(page.getByPlaceholder('myrepo')).toBeVisible();
    await expect(page.getByText('Method:')).toBeVisible();
    await expect(page.getByText('migratedtcardoso').first()).toBeVisible();
  });

  test('Start Migration button disabled when fields empty', async ({ page }) => {
    await page.getByRole('button', { name: /Migrations/i }).click();
    
    const startBtn = page.getByRole('button', { name: 'Start Migration' });
    await expect(startBtn).toBeDisabled();
  });

  test('Fill sample ADO data and start CLI migration', async ({ page }) => {
    await page.getByRole('button', { name: /Migrations/i }).click();
    
    // Fill from sample: https://dev.azure.com/tcardosoorg/myshuttle/_git/newone
    await page.getByPlaceholder('myorg').fill(SAMPLE.adoOrg);
    await page.getByPlaceholder('myproject').fill(SAMPLE.adoProject);
    await page.getByPlaceholder('myrepo').fill(SAMPLE.adoRepo);
    
    const startBtn = page.getByRole('button', { name: 'Start Migration' });
    await expect(startBtn).toBeEnabled();
    
    // Start migration
    await startBtn.click();
    
    // Wait for the migration to appear in the Recent Migrations list
    // The MigrationCard shows "adoOrg/adoProject/adoRepo"
    await expect(page.getByText(`${SAMPLE.adoOrg}/${SAMPLE.adoProject}/${SAMPLE.adoRepo}`).first()).toBeVisible({ timeout: 15000 });
    
    // Form should be cleared after submission
    await expect(page.getByPlaceholder('myorg')).toHaveValue('');
  });

  test('Migration job appears in Activity tab', async ({ page }) => {
    await page.getByRole('button', { name: /Migrations/i }).click();
    
    // Start a migration
    await page.getByPlaceholder('myorg').fill(SAMPLE.adoOrg);
    await page.getByPlaceholder('myproject').fill(SAMPLE.adoProject);
    await page.getByPlaceholder('myrepo').fill(SAMPLE.adoRepo);
    await page.getByRole('button', { name: 'Start Migration' }).click();
    
    // Wait for it to appear in the list
    await expect(page.getByText(`${SAMPLE.adoOrg}/${SAMPLE.adoProject}/${SAMPLE.adoRepo}`).first()).toBeVisible({ timeout: 15000 });
    
    // Switch to Activity tab
    await page.getByRole('button', { name: /Activity/i }).click();
    await expect(page.getByText('Activity Log')).toBeVisible();
    
    // Wait for polling to load jobs (3s interval)
    await expect(page.getByText(/migration/i).first()).toBeVisible({ timeout: 15000 });
  });
});

test.describe('Native App - Assessment Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BASE_URL);
    await page.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify({
        state: {
          githubOrg: 'migratedtcardoso',
          githubPat: 'ghp_test123',
          adoPat: 'ado_test456',
          migrationMethod: 'cli',
        },
        version: 0,
      }));
    }, STORE_KEY);
    await page.reload();
  });

  test('Assessment form renders correctly', async ({ page }) => {
    await page.getByRole('button', { name: /Assessments/i }).click();
    
    await expect(page.getByText('Start New Assessment')).toBeVisible();
    await expect(page.getByPlaceholder('myorg')).toBeVisible();
    await expect(page.getByPlaceholder('myrepo')).toBeVisible();
  });
});

test.describe('Backend API Direct Tests', () => {
  test('Health check returns OK', async ({ request }) => {
    const response = await request.get(`${API_URL}/health`);
    expect(response.ok()).toBeTruthy();
    
    const data = await response.json();
    expect(data.status).toBe('ok');
    expect(data.timestamp).toBeTruthy();
  });

  test('GET /api/migrations returns job list', async ({ request }) => {
    const response = await request.get(`${API_URL}/api/migrations`);
    expect(response.ok()).toBeTruthy();
    
    const data = await response.json();
    expect(data).toHaveProperty('jobs');
    expect(Array.isArray(data.jobs)).toBeTruthy();
  });

  test('GET /api/status/jobs returns job list', async ({ request }) => {
    const response = await request.get(`${API_URL}/api/status/jobs`);
    expect(response.ok()).toBeTruthy();
    
    const data = await response.json();
    expect(data).toHaveProperty('jobs');
    expect(data).toHaveProperty('count');
  });

  test('POST /api/migrations validates required fields', async ({ request }) => {
    const response = await request.post(`${API_URL}/api/migrations`, {
      data: { method: 'cli' },
    });
    
    expect(response.status()).toBe(400);
    const data = await response.json();
    expect(data.error).toContain('Missing required fields');
  });

  test('POST /api/migrations starts CLI migration with sample data', async ({ request }) => {
    const response = await request.post(`${API_URL}/api/migrations`, {
      data: {
        method: 'cli',
        adoOrg: SAMPLE.adoOrg,
        adoProject: SAMPLE.adoProject,
        adoRepo: SAMPLE.adoRepo,
        githubOrg: 'migratedtcardoso',
        githubPat: 'ghp_test123',
        adoPat: 'ado_test456',
      },
    });
    
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data).toHaveProperty('jobId');
    expect(data.status).toBe('started');
    
    // Wait for async handler to finish
    await new Promise(r => setTimeout(r, 3000));
    
    // Verify job was created and completed
    const jobResponse = await request.get(`${API_URL}/api/migrations/${data.jobId}`);
    expect(jobResponse.ok()).toBeTruthy();
    
    const job = await jobResponse.json();
    expect(job.adoOrg).toBe(SAMPLE.adoOrg);
    expect(job.adoProject).toBe(SAMPLE.adoProject);
    expect(job.adoRepo).toBe(SAMPLE.adoRepo);
    expect(job.method).toBe('cli');
    expect(job.status).toBe('success');
    expect(job.command).toContain('gh ado2gh generate-script');
    expect(job.command).toContain(SAMPLE.adoOrg);
    expect(job.command).toContain('migratedtcardoso');
  });

  test('POST /api/assessments validates required fields', async ({ request }) => {
    const response = await request.post(`${API_URL}/api/assessments`, {
      data: {},
    });
    
    expect(response.status()).toBe(400);
    const data = await response.json();
    expect(data.error).toContain('Missing required fields');
  });

  test('GET nonexistent job returns 404', async ({ request }) => {
    const response = await request.get(`${API_URL}/api/migrations/nonexistent-job-id`);
    expect(response.status()).toBe(404);
  });
});
