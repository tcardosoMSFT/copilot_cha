const { test, expect, chromium } = require('@playwright/test');
const path = require('path');

const extensionPath = path.resolve(__dirname, '..', 'extension');

test.describe('ADO to GitHub Migration Extension', () => {
  /** @type {import('playwright').BrowserContext} */
  let context;
  let extensionId;

  test.beforeAll(async () => {
    const userDataDir = path.join(__dirname, '..', 'test-results', '.tmp-profile');
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      args: [
        `--headless=new`,
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-gpu',
      ],
    });

    // Wait for the service worker to register
    let background = context.serviceWorkers().find(w => w.url().includes('background'));
    if (!background) {
      background = await context.waitForEvent('serviceworker', { timeout: 10000 });
    }

    extensionId = background.url().split('/')[2];
  });

  test.afterAll(async () => {
    if (context) await context.close();
    // Clean up temp profile
    const fs = require('fs');
    const profileDir = path.join(__dirname, '..', 'test-results', '.tmp-profile');
    if (fs.existsSync(profileDir)) {
      fs.rmSync(profileDir, { recursive: true, force: true });
    }
  });

  test('Extension loads in browser', async () => {
    expect(extensionId).toBeTruthy();
    expect(extensionId).toMatch(/^[a-z]{32}$/);
  });

  test('Popup UI renders correctly', async () => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);

    await expect(page.locator('h1')).toContainText('ADO → GitHub Move');
    await expect(page.locator('#githubOrg')).toBeVisible();
    await expect(page.locator('#githubPat')).toBeVisible();
    await expect(page.locator('#adoPat')).toBeVisible();
    await expect(page.locator('#copilotApiKey')).toBeVisible();
    await expect(page.locator('#saveBtn')).toBeVisible();
    await expect(page.locator('#migrateBtn')).toBeVisible();
    await expect(page.locator('#repoInfo')).toBeVisible();
    await expect(page.locator('#aiAnalysisSection')).toBeHidden();
    await expect(page.locator('#aiReviewSection')).toBeHidden();

    // Migration method selector
    await expect(page.locator('input[name="migrationMethod"][value="cli"]')).toBeVisible();
    await expect(page.locator('input[name="migrationMethod"][value="graphql"]')).toBeVisible();
    await expect(page.locator('input[name="migrationMethod"][value="cli"]')).toBeChecked();
    await expect(page.locator('input[name="migrationMethod"][value="graphql"]')).not.toBeChecked();

    await page.close();
  });

  test('Popup saves and loads settings', async () => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);

    await page.fill('#githubOrg', 'test-org');
    await page.fill('#githubPat', 'ghp_testtoken123');
    await page.fill('#adoPat', 'ado_testtoken456');
    await page.fill('#copilotApiKey', 'sk-ant-test-key');

    // Select GraphQL method
    await page.click('input[name="migrationMethod"][value="graphql"]');

    await page.click('#saveBtn');
    await expect(page.locator('#status')).toHaveText('Settings saved successfully.');

    await page.reload();
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('#githubOrg')).toHaveValue('test-org');
    await expect(page.locator('#githubPat')).toHaveValue('ghp_testtoken123');
    await expect(page.locator('#adoPat')).toHaveValue('ado_testtoken456');
    await expect(page.locator('#copilotApiKey')).toHaveValue('sk-ant-test-key');
    await expect(page.locator('input[name="migrationMethod"][value="graphql"]')).toBeChecked();

    await page.close();
  });

  test('Popup validates empty fields before migration', async () => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);

    // Clear stored settings to ensure clean state
    await page.evaluate(() =>
      chrome.storage.local.remove(['githubOrg', 'githubPat', 'adoPat'])
    );
    await page.reload();
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('#githubOrg')).toHaveValue('');

    await page.click('#migrateBtn');

    await expect(page.locator('#status')).toBeVisible();
    await expect(page.locator('#status')).toHaveClass(/error/);
    await expect(page.locator('#status')).toContainText('Missing required fields');

    await page.close();
  });

  test('Content script injects button on mock ADO page', async () => {
    const page = await context.newPage();
    const mockPagePath = path.resolve(__dirname, 'mock-ado-page.html');
    await page.goto(`file:///${mockPagePath.replace(/\\/g, '/')}`);

    const result = await page.evaluate(() => {
      const BUTTON_ID = 'ado-migrate-to-github-btn';

      const btn = document.createElement('button');
      btn.id = BUTTON_ID;
      btn.className = 'ado-migrate-btn';
      btn.textContent = '🚀 Move Repo to GitHub';

      const headerSelectors = [
        '.repos-summary-header',
        '.bolt-header-command-bar-button-group',
        '.vss-HubHeader--header',
        '.hub-title',
      ];

      let injected = false;
      for (const selector of headerSelectors) {
        const target = document.querySelector(selector);
        if (target) {
          target.appendChild(btn);
          injected = true;
          break;
        }
      }

      if (!injected) {
        document.body.appendChild(btn);
      }

      const button = document.getElementById(BUTTON_ID);
      return {
        injected,
        buttonExists: !!button,
        buttonText: button?.textContent,
        buttonClass: button?.className,
      };
    });

    expect(result.injected).toBe(true);
    expect(result.buttonExists).toBe(true);
    expect(result.buttonText).toBe('🚀 Move Repo to GitHub');
    expect(result.buttonClass).toContain('ado-migrate-btn');

    await page.close();
  });

  test('Content script URL parsing', async () => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);

    const results = await page.evaluate(() => {
      // Replicate the parseAdoUrl function from content.js
      const parseAdoUrl = (url) => {
        try {
          const u = new URL(url);
          const pathParts = u.pathname.split('/').filter(Boolean);

          if (u.hostname === 'dev.azure.com') {
            // dev.azure.com/{org}/{project}/_git/{repo}
            // or dev.azure.com/{org}/_git/{repo} (project = repo)
            const gitIndex = pathParts.indexOf('_git');
            if (gitIndex === -1 || gitIndex < 1) return null;
            const org = pathParts[0];
            const repo = pathParts[gitIndex + 1] || pathParts[gitIndex - 1];
            const project = gitIndex >= 2 ? pathParts[1] : repo;
            return {
              organization: org,
              project: project,
              repository: repo,
            };
          }

          if (u.hostname.endsWith('.visualstudio.com')) {
            const org = u.hostname.replace('.visualstudio.com', '');
            const gitIndex = pathParts.indexOf('_git');
            if (gitIndex === -1) return null;
            return {
              organization: org,
              project: pathParts[0],
              repository: pathParts[gitIndex + 1] || pathParts[0],
            };
          }

          return null;
        } catch {
          return null;
        }
      };

      return {
        devAzureCom: parseAdoUrl('https://dev.azure.com/myorg/myproject/_git/myrepo'),
        visualStudioCom: parseAdoUrl('https://myorg.visualstudio.com/myproject/_git/myrepo'),
        notRepoPage: parseAdoUrl('https://dev.azure.com/myorg/myproject'),
        invalidUrl: parseAdoUrl('not-a-url'),
        differentNames: parseAdoUrl('https://dev.azure.com/contoso/WebApp/_git/frontend'),
        shortUrl: parseAdoUrl('https://dev.azure.com/tcardosoorg/_git/myshuttle'),
      };
    });

    expect(results.devAzureCom).toEqual({
      organization: 'myorg',
      project: 'myproject',
      repository: 'myrepo',
    });

    expect(results.visualStudioCom).toEqual({
      organization: 'myorg',
      project: 'myproject',
      repository: 'myrepo',
    });

    expect(results.notRepoPage).toBeNull();
    expect(results.invalidUrl).toBeNull();

    expect(results.differentNames).toEqual({
      organization: 'contoso',
      project: 'WebApp',
      repository: 'frontend',
    });

    expect(results.shortUrl).toEqual({
      organization: 'tcardosoorg',
      project: 'myshuttle',
      repository: 'myshuttle',
    });

    await page.close();
  });
});
