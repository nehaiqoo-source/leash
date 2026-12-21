// npm run setup [-- --new-agent] [-- --token USDC]
import { readEnvFile, writeEnvFile } from "../apps/demo/src/env.ts";
import { registerFacilitator, setup } from "../apps/demo/src/setup.ts";
import { cliFlags } from "../apps/demo/src/flags.ts";

const { newAgent, token } = cliFlags(process.argv.slice(2));
const env = await setup(readEnvFile(), { newAgent, token });
writeEnvFile(env);
registerFacilitator(env);
console.log("Setup done: .env written (testnet only).");
