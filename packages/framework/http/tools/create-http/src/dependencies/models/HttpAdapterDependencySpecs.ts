import { HttpAdapter } from '../../models/HttpAdapter.js';

export interface AdapterDependencySpec {
  builtDependencies?: readonly string[];
  dependencies: readonly string[];
  devDependencies?: readonly string[];
}

/**
 * Always-installed runtime dependencies, regardless of adapter.
 */
export const BASE_DEPENDENCY_NAMES: readonly string[] = [
  '@inversifyjs/config',
  '@inversifyjs/config-dotenv',
  '@inversifyjs/http-core',
  '@inversifyjs/http-insights',
  '@inversifyjs/http-open-api',
  '@inversifyjs/http-validation',
  '@inversifyjs/logger',
  '@inversifyjs/open-api-types',
  '@inversifyjs/open-api-validation',
  'ajv',
  'ajv-formats',
  'inversify',
  // Peer dependency of @inversifyjs/container. Yarn does not install peers.
  'reflect-metadata',
  'winston',
  'zod',
];

/**
 * Always-allowed install-time scripts. Adapter/DB specs may add more.
 */
export const BASE_BUILT_DEPENDENCY_NAMES: readonly string[] = [
  // Prisma 7 engines, a dependency of @inversifyjs/http-insights.
  '@prisma/engines',
  // Dependency of swagger-ui-dist, used by @inversifyjs/http-open-api.
  '@scarf/scarf',
  // Native addon imported by @inversifyjs/http-insights when the dev profiler is enabled.
  'better-sqlite3',
  // Prisma 7 CLI, a dependency of @inversifyjs/http-insights.
  'prisma',
];

/**
 * Always-installed tooling/dev dependencies.
 */
export const BASE_DEV_DEPENDENCY_NAMES: readonly string[] = [
  '@inversifyjs/foundation-oxfmt-config',
  '@inversifyjs/foundation-oxlint-config',
  '@inversifyjs/foundation-typescript-config',
  '@types/node',
  'oxfmt',
  'oxlint',
  'oxlint-tsgolint',
  'typescript',
];

/**
 * Per-adapter dependency names. Versions are resolved from the Renovate-tracked
 * dependency catalog (`templates/base/package.json`).
 */
export const HTTP_ADAPTER_DEPENDENCY_SPECS: Record<
  HttpAdapter,
  AdapterDependencySpec
> = {
  [HttpAdapter.express]: {
    dependencies: ['@inversifyjs/http-express', 'express'],
    devDependencies: ['@types/express'],
  },
  [HttpAdapter.fastify]: {
    dependencies: ['@inversifyjs/http-fastify', 'fastify'],
  },
  [HttpAdapter.hono]: {
    dependencies: ['@hono/node-server', '@inversifyjs/http-hono', 'hono'],
  },
  [HttpAdapter.uwebsockets]: {
    builtDependencies: ['uWebSockets.js'],
    dependencies: ['@inversifyjs/http-uwebsockets', 'uWebSockets.js'],
  },
};
