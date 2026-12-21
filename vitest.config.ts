import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["packages/*/src/**/*.test.ts", "apps/*/src/**/*.test.{ts,tsx}"],
          exclude: ["**/*.testnet.test.ts", "**/node_modules/**"],
        },
      },
      {
        test: {
          name: "testnet",
          include: ["packages/*/src/**/*.testnet.test.ts", "apps/*/src/**/*.testnet.test.ts"],
          testTimeout: 180_000,
          hookTimeout: 180_000,
        },
      },
    ],
  },
});
