import { defineConfig } from "@playwright/test";
const production=Boolean(process.env.BIOLENS_E2E_PRODUCTION);
const isolatedPort=process.env.BIOLENS_E2E_PORT;
if(isolatedPort&&!production)throw new Error('BIOLENS_E2E_PORT requires BIOLENS_E2E_PRODUCTION=1.');
const port=Number(isolatedPort||(production?3001:5173));
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('BIOLENS_E2E_PORT must be a valid TCP port.');
const baseURL=`http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: "./e2e",
  timeout: 120000,
  expect: { timeout: 20000 },
  workers: 1,
  use: {
    baseURL,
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
    url: baseURL,
    env: production?{PORT:String(port)}:undefined,
    reuseExistingServer: !isolatedPort,
    timeout: 60000,
  },
});
