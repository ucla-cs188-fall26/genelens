import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import {buildLineage} from './server/build-lineage.js';
export default defineConfig({
  define: {__BIOLENS_BUILD__: JSON.stringify(buildLineage())},
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:3001",
      "/socket": { target: "ws://127.0.0.1:3001", ws: true },
    },
  },
  build: { chunkSizeWarningLimit: 1200 },
});
