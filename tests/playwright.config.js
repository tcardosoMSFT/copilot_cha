const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: '.',
  timeout: 30000,
  globalTimeout: 120000,
  workers: 1,
  retries: 0,
});
