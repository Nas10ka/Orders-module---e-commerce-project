import type { Config } from "jest";
const common = {
  rootDir: process.cwd(),
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { tsconfig: "apps/api/tsconfig.json" }],
  },
  testTimeout: 90000,
};
const config: Config = {
  projects: [
    {
      ...common,
      displayName: "unit",
      testMatch: ["<rootDir>/apps/api/test/unit/**/*.spec.ts"],
    },
    {
      ...common,
      displayName: "integration",
      testMatch: ["<rootDir>/apps/api/test/integration/**/*.spec.ts"],
    },
  ],
};
export default config;
