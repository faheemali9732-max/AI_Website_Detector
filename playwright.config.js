const { defineConfig } = require('@playwright/test');

const aiCommand = process.platform === 'win32' ? 'py ai_engine/app.py' : 'python3 ai_engine/app.py';

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 45000,
  use: {
    baseURL: process.env.FRONTEND_URL || 'http://localhost:5173',
    headless: true,
  },
  webServer: [
    {
      command: aiCommand,
      url: 'http://127.0.0.1:8000/health',
      reuseExistingServer: true,
      timeout: 30000,
    },
    {
      command: 'node backend/src/server.js',
      url: 'http://127.0.0.1:5000/api/v1/ready',
      reuseExistingServer: true,
      timeout: 45000,
    },
    {
      command: 'npm --prefix frontend run dev',
      url: 'http://127.0.0.1:5173/',
      reuseExistingServer: true,
      timeout: 30000,
    },
  ],
});
