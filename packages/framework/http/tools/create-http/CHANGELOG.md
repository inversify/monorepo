# @inversifyjs/create-http

## 0.10.0

### Minor Changes

- Updated generated app to rely on Prisma 8 and `@inversifyjs/prisma@2`.
- Updated generated app with `prisma/contract.prisma` instead of `prisma/schema.prisma`.
- Updated generated `db:generate` and `db:migrate` scripts to rely on `prisma contract emit` and `prisma db migrate`.
- Updated generated `add-resource` skill with Prisma 8 conventions.
- Fixed generated app to install `reflect-metadata`, so apps installed with Yarn no longer crash at startup.
- Fixed generated app to install an `oxfmt` version supported by `@inversifyjs/foundation-oxfmt-config`, so `npm install` no longer fails.
Updated `ts-morph` dependency to `29.1.1`.

## 0.9.5

### Patch Changes

- Fixed PrismaClient injection

## 0.9.4

### Patch Changes

- Updated hono to v5

## 0.9.3

### Patch Changes

- Updated templates to use `hono@5`

## 0.9.2

### Patch Changes

- Updated typescript to 7.1

## 0.9.1

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.

## 0.9.0

### Minor Changes

- Updated generated app to be on top of ts7, oxcfmt and oxclint.
- Updated generated app to expose a dev profiler on top of DEV_PROFILER_ENABLED env var.

## 0.8.1

### Patch Changes

- Parity version.

## 0.8.0

### Minor Changes

Scaffold todo use-case handlers behind a shared `Handler` contract so controllers stay HTTP-only.

## 0.7.0

### Minor Changes

- Added api model option to allow schema first generation

## 0.6.0

### Minor Changes

Add an `add-resource` agent skill to generated HTTP applications for implementing complete Prisma-backed resources with the scaffold's hexagonal architecture.

## 0.5.0

### Minor Changes

Version the scaffolded todo and status APIs under `/v1`, use camelCase domain timestamps, return versioned API models via `Builder` mappings, and nest adapter files under role folders (`adapters`, `builders`, `containerModules`).

## 0.4.1

### Patch Changes

Include the scaffold `.gitignore` in the published package by shipping it as `.gitignore.template`, and stop packing compiled tests and fixtures.

## 0.4.0

### Minor Changes

- Scaffolded apps bind a `ConsoleLogger` factory whose log levels come from `LOG_LEVELS`.
- Replaced `HttpAdapter`, `DbAdapter`, and `PackageManager` string unions with enums.
- Updated Yarn scaffolds to pin Yarn Berry via Corepack (`packageManager`) and a Renovate-tracked berry version catalog.

### Patch Changes

- Limited uWebSockets `@CaptureRequestValues` to POST and PATCH todo endpoints that read the request body.
- Added `@SetHeader('Content-Type', 'application/json')` on uWebSockets JSON todo endpoints.
- Updated uWebsockets.js integration with missing captured values

## 0.3.0

### Minor Changes

- Updated `createHttpApp` with db config.

### Patch Changes

- Updated `createHttpApp` to rely on config package.

## 0.2.0

### Minor Changes

- Added `create-inversify-http` bin.
