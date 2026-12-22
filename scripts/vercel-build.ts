// Writes .vercel/output (Vercel Build Output API v3): the dashboard as static files and the API as one
// bundled Node function at /api. Bundling avoids relying on Vercel to compile our TS-source workspaces.
import { build as esbuild } from "esbuild";
import { build as vite } from "vite";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Visitors' wallet keys live in the browser, so the page may run only its own scripts and talk only to these hosts.
const SECURITY_HEADERS = {
  "Content-Security-Policy": [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'self' https://soroban-testnet.stellar.org https://horizon-testnet.stellar.org https://friendbot.stellar.org",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const out = ".vercel/output";
rmSync(out, { recursive: true, force: true });

await vite({ root: "apps/web", configFile: "apps/web/vite.config.ts", logLevel: "warn", build: { outDir: join(process.cwd(), out, "static"), emptyOutDir: true } });

const fn = join(out, "functions", "api.func");
mkdirSync(fn, { recursive: true });
await esbuild({
  entryPoints: ["apps/api/src/vercel-entry.ts"],
  outfile: join(fn, "index.mjs"),
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  // PGlite is only for local runs (Vercel uses Neon). Keep it and its drizzle driver out of the bundle so both
  // stay behind createDb's dynamic import (a bundled driver would hoist a static import and crash on load).
  external: ["@electric-sql/pglite", "drizzle-orm/pglite"],
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: "warning",
});
// Guard: the function has no node_modules, so a top-level import of a local-only package crashes every request.
const bundled = readFileSync(join(fn, "index.mjs"), "utf8");
const staticLocalOnly = bundled.match(/^import [^\n]*from "(@electric-sql\/pglite|drizzle-orm\/pglite)[^"]*";$/m);
if (staticLocalOnly) throw new Error(`[vercel-build] bundle statically imports local-only ${staticLocalOnly[1]}`);
// 60 s: a payment can take over 30 s on a cold start, and cutting it off after settlement would lose the paid answer.
writeFileSync(join(fn, ".vc-config.json"), JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: 60 }, null, 2));
writeFileSync(
  join(out, "config.json"),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: "/(.*)", headers: SECURITY_HEADERS, continue: true },
        { src: "^/api(?:/.*)?$", dest: "/api" },
        { handle: "filesystem" },
        { src: "/(.*)", dest: "/index.html" },
      ],
    },
    null,
    2,
  ),
);
console.log(`[vercel-build] wrote ${out}`);
