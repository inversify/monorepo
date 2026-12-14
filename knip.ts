import { type KnipConfig, type WorkspaceProjectConfig } from "knip";

const defaultWorkspaceProjectConfig: WorkspaceProjectConfig & {
  entry: string[];
  ignoreDependencies: string[];
  project: string[];
} = {
  entry: ["**/?(*.)+(spec|spec-d).[jt]s?(x)"],
  ignoreDependencies: [],
  project: ["**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx}!", "!vitest.config.stryker.mjs", "!**/__mocks__"],
  rollup: {
    entry: "*rollup.config.mjs",
  },
};

export default {
  commitlint: {
    config: "config/commitlint/commitlint.config.js",
  },
  docusaurus: false,
  ignoreWorkspaces: [
    "packages/docs/services/inversify-binding-decorators-site",
    "packages/docs/services/inversify-framework-site",
    "packages/docs/services/inversify-site",
    "packages/docs-mintlify",
  ],
  pnpm: {
    config: ["package.json"],
    entry: [".pnpmfile.{cjs,mjs}"],
  },
  workspaces: {
    ".": {
      entry: [],
      ignoreDependencies: [
        ...defaultWorkspaceProjectConfig.ignoreDependencies,
        // OpenSpec CLI for agents. Renovate bumps it and regenerates .agents/skills.
        "@fission-ai/openspec",
      ],
      project: [],
    },
    "packages/container/examples/*": defaultWorkspaceProjectConfig,
    "packages/container/libraries/*": defaultWorkspaceProjectConfig,
    "packages/container/tools/*": defaultWorkspaceProjectConfig,
    "packages/container/tools/container-benchmarks": {
      ...defaultWorkspaceProjectConfig,
      entry: ["src/bin/run.ts"],
    },
    "packages/container/tools/e2e-tests": {
      entry: [
        "config/*.js",
        "src/*/parameters/*.ts",
        "src/*/step-definitions/*.ts",
        "src/app/hooks/*.ts",
        "src/app/setup/*.ts",
      ],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: [...defaultWorkspaceProjectConfig.project, "!config/*"],
    },
    "packages/docs/services/*": defaultWorkspaceProjectConfig,
    "packages/docs/tools/*": defaultWorkspaceProjectConfig,
    "packages/docs-mintlify": defaultWorkspaceProjectConfig,
    "packages/docs/tools/binding-decorators-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-db-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: [
        ...defaultWorkspaceProjectConfig.ignoreDependencies,
        // Required by `prisma generate`; not imported from application source.
        "@prisma/client",
      ],
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-graphql-code-examples": {
      entry: ["src/examples/**/*.{mts,ts}", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-grpc-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: [...defaultWorkspaceProjectConfig.ignoreDependencies, "ts-proto"],
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-http-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-http-open-api-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-http-opentelemetry-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-config-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-logger-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-patterns-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/inversify-validation-code-examples": {
      entry: ["src/examples/**/*.ts", "src/scripts/generateExamples/index.ts"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/docs/tools/react-code-runner": {
      ...defaultWorkspaceProjectConfig,
      ignoreDependencies: [
        ...defaultWorkspaceProjectConfig.ignoreDependencies,
        "@inversifyjs/common",
        "@inversifyjs/container",
        "ts-loader",
      ],
    },
    "packages/foundation/libraries/*": defaultWorkspaceProjectConfig,
    "packages/foundation/tools/*": defaultWorkspaceProjectConfig,
    "packages/foundation/tools/oxfmt-config": {
      ...defaultWorkspaceProjectConfig,
      entry: ["index.d.ts"],
    },
    "packages/foundation/tools/oxlint-config": {
      ...defaultWorkspaceProjectConfig,
      entry: ["index.d.ts"],
      ignoreDependencies: [
        ...defaultWorkspaceProjectConfig.ignoreDependencies,
        "@inversifyjs/eslint-plugin-require-extensions",
      ],
    },
    "packages/foundation/tools/prettier-config": {
      entry: ["{cjs,esm}/index.{js,d.ts}"],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/framework/*": defaultWorkspaceProjectConfig,
    "packages/framework/grpc/libraries/*": defaultWorkspaceProjectConfig,
    "packages/framework/grpc/tools/e2e-tests": {
      entry: [
        "config/*.mjs",
        "src/*/parameters/*.ts",
        "src/**/step-definitions/*.ts",
        "src/app/hooks/*.ts",
        "src/app/setup/*.ts",
        "src/hero/generated/hero.ts",
      ],
      ignoreDependencies: [...defaultWorkspaceProjectConfig.ignoreDependencies, "ts-proto"],
      project: [...defaultWorkspaceProjectConfig.project, "!config/*"],
    },
    "packages/framework/http/libraries/*": defaultWorkspaceProjectConfig,
    "packages/framework/http/tools/*": defaultWorkspaceProjectConfig,
    "packages/framework/http/tools/create-http": {
      entry: [
        "evals/add-resource/*.mjs",
        "evals/add-resource/providers/*.mjs",
        "src/cli/runCreateHttp.entrypoint.ts",
      ],
      ignoreDependencies: ["@opencode-ai/sdk"],
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/framework/http/tools/e2e-tests": {
      entry: [
        "config/*.mjs",
        "src/*/parameters/*.ts",
        "src/**/step-definitions/*.ts",
        "src/app/hooks/*.ts",
      ],
      ignoreDependencies: defaultWorkspaceProjectConfig.ignoreDependencies,
      project: [...defaultWorkspaceProjectConfig.project, "!config/*"],
    },
    "packages/framework/http/tools/http-benchmarks": {
      entry: [
        "src/bin/run.ts",
        "src/index.ts",
        "src/k6/scenario/*.ts",
        "src/scenario-setups/*/*.ts",
      ],
      ignoreDependencies: [...defaultWorkspaceProjectConfig.ignoreDependencies, "k6"],
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/framework/http/tools/http-insights": {
      ...defaultWorkspaceProjectConfig,
      ignoreDependencies: [
        ...defaultWorkspaceProjectConfig.ignoreDependencies,
        // Required by `prisma generate`; not imported from application source.
        "@prisma/client",
      ],
    },
    "packages/framework/http/tools/http-insights-ui": {
      entry: ["src/index.ts", "**/?(*.)+(spec|spec-d).[jt]s?(x)", "index.html"],
      project: defaultWorkspaceProjectConfig.project,
    },
    "packages/framework/validation/libraries/*": defaultWorkspaceProjectConfig,
    "packages/json-schema/libraries/*": defaultWorkspaceProjectConfig,
    "packages/logger": defaultWorkspaceProjectConfig,
    "packages/open-api/libraries/*": defaultWorkspaceProjectConfig,
    "packages/uri": defaultWorkspaceProjectConfig,
  },
} satisfies KnipConfig;
