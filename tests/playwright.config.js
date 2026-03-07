const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: '.',
  timeout: 30000,
  globalTimeout: 120000,
  workers: 1,
  retries: 0,
  use: {
    baseURL: 'http://localhost:5173',
  },
  projects: [
    {
      name: 'native-app',
      testMatch: 'native-app.spec.js',
      use: {
        browserName: 'chromium',
        headless: false,
      },
    },
    {
      name: 'extension',
      testMatch: 'extension.spec.js',
    },
  ],
});
