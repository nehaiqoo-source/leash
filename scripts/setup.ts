// npm run setup [-- --new-agent] [-- --token USDC]
import { readEnvFile, writeEnvFile } from "../apps/demo/src/env.ts";
import { registerFacilitator, setup } from "../apps/demo/src/setup.ts";

const args = process.argv.slice(2);
const tokenAt = args.indexOf("--token");
const env = await setup(readEnvFile(), { newAgent: args.includes("--new-agent"), token: tokenAt >= 0 ? args[tokenAt + 1] : undefined });
writeEnvFile(env);
registerFacilitator(env);
console.log("Setup done: .env written (testnet only).");
