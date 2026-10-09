import { defineConfig } from "@playwright/test";
const production=Boolean(process.env.BIOLENS_E2E_PRODUCTION);
export default defineConfig({
  testDir: "./e2e",
  timeout: 120000,
  expect: { timeout: 20000 },
  workers: 1,
  use: {
    baseURL: production?"http://127.0.0.1:3001":"http://127.0.0.1:5173",
    viewport: { width: 1440, height: 1000 },
    launchOptions: {
      args: process.env.BIOLENS_NATIVE_GPU
        ? ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-webgl"]
        : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
    screenshot: "only-on-failure",
    trace: "off",
  },
  webServer: {
    command: production?"npm start":"npm run dev",
    url: production?"http://127.0.0.1:3001":"http://127.0.0.1:5173",
    reuseExistingServer: true,
    timeout: 60000,
  },
});
