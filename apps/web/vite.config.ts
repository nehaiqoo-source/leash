import { defineConfig } from "vite";

// Dev: /api/* goes to the local API (npm run demo starts it on :4000) without the /api prefix.
export default defineConfig({
  root: import.meta.dirname,
  server: {
    proxy: { "/api": { target: process.env.API_URL ?? "http://localhost:4000", rewrite: (p) => p.replace(/^\/api/, "") } },
  },
});
