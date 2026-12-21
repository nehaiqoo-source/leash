// @stellar/mpp 0.7.1 (latest) is written against @stellar/stellar-sdk ^15, whose XDR objects have
// accessor methods (.v1(), .switch()). The rest of Leash needs ^17 (@x402/stellar). npm with
// legacy-peer-deps never installs peers, so @stellar/mpp would load the hoisted 17 and break.
// This gives @stellar/mpp its own nested copy of SDK 15. Runs on postinstall; idempotent.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SDK = "15.1.0";
const mppDir = join(process.cwd(), "node_modules", "@stellar", "mpp");
const nested = join(mppDir, "node_modules", "@stellar", "stellar-sdk", "package.json");

if (!existsSync(mppDir)) process.exit(0);
if (existsSync(nested) && JSON.parse(readFileSync(nested, "utf8")).version === SDK) process.exit(0);

// Install SDK 15 in a private staging folder, then copy its whole tree under @stellar/mpp.
const stage = join(process.cwd(), "node_modules", ".leash-mpp-sdk");
mkdirSync(stage, { recursive: true });
writeFileSync(join(stage, "package.json"), JSON.stringify({ name: "leash-mpp-sdk", private: true, dependencies: { "@stellar/stellar-sdk": SDK } }));
execFileSync("npm", ["install", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund", "--legacy-peer-deps"], { cwd: stage, stdio: "inherit" });
const target = join(mppDir, "node_modules");
mkdirSync(target, { recursive: true });
for (const entry of readdirSync(join(stage, "node_modules"))) {
  if (entry.startsWith(".")) continue;
  cpSync(join(stage, "node_modules", entry), join(target, entry), { recursive: true, force: true });
}
console.log(`[leash] @stellar/mpp now uses @stellar/stellar-sdk ${SDK}`);
