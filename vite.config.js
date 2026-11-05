import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import {buildLineage} from './server/build-lineage.js';
export default defineConfig({
  base: "./",
  define: {__BIOLENS_BUILD__: JSON.stringify(buildLineage())},
  plugins: [react()],
  // Historical worktrees contain their own HTML entry points. They are evidence,
  // not additional applications to crawl/prebundle when starting this workspace.
  optimizeDeps: { entries: ["index.html"] },
  server: {
    port: 5173,
    watch: { ignored: ["**/problems/**", "**/artifacts/**", "**/test-results/**", "**/data/**", "**/.venv/**"] },
    proxy: {
      "/api": "http://127.0.0.1:3001",
      "/socket": { target: "ws://127.0.0.1:3001", ws: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 1200,
    // Vendor code changes far less often than the app, so a redeploy leaves
    // these immutable chunks cached in the browser.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/node_modules\/three\//.test(id)) return "vendor-three";
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "vendor-react";
        },
      },
    },
  },
});
