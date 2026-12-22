import { build } from "esbuild";
import { defineConfig, type Plugin } from "vite";

/** The MCP server as one file, served by the site at /leash-mcp.mjs: visitors connect Claude without cloning the repo. */
function mcpBundle(): Plugin {
  const bundle = async () =>
    (
      await build({
        entryPoints: [`${import.meta.dirname}/../mcp/src/server.ts`],
        bundle: true,
        write: false,
        platform: "node",
        target: "node22",
        format: "esm",
        legalComments: "none",
        banner: { js: "import { createRequire as leashRequire } from 'node:module'; const require = leashRequire(import.meta.url);" },
        logLevel: "warning",
      })
    ).outputFiles[0].text;
  return {
    name: "leash-mcp-bundle",
    configureServer(server) {
      server.middlewares.use("/leash-mcp.mjs", (_req, res, next) => {
        bundle().then((js) => res.setHeader("content-type", "text/javascript").end(js), next);
      });
    },
    async generateBundle() {
      this.emitFile({ type: "asset", fileName: "leash-mcp.mjs", source: await bundle() });
    },
  };
}

// Dev: /api/* goes to the local API (npm run demo starts it on :4000) without the /api prefix, /api/seller to the seller.
export default defineConfig({
  root: import.meta.dirname,
  plugins: [mcpBundle()],
  server: {
    proxy: {
      "/api/seller": { target: process.env.SELLER_URL ?? "http://localhost:4021", rewrite: (p) => p.replace(/^\/api\/seller/, "") },
      "/api": { target: process.env.API_URL ?? "http://localhost:4000", rewrite: (p) => p.replace(/^\/api/, "") },
    },
  },
});
