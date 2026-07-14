import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev server proxies /api to the Express server on :4000, so the client
// can just call fetch("/api/...") in both dev and production -- no
// hardcoded host, and no CORS to think about either way.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://localhost:4000",
    },
  },
  build: {
    outDir: "../server/public",
    emptyOutDir: true,
  },
});
