# AGENTS.md - `@inversifyjs/create-http`

## Package Overview

CLI scaffolder that generates a standalone InversifyJS HTTP application.

Published as `@inversifyjs/create-http` with bin `create-inversify-http`.

```bash
# From this package (after build)
node ./bin/create-inversify-http.js ./my-app --pm pnpm --adapter express

# Help is generated from citty args (do not hand-write help text)
node ./bin/create-inversify-http.js --help
```

Current recipe knobs:

- **Package manager**: `npm` | `pnpm` | `yarn`
- **HTTP adapter**: `express` | `fastify` | `hono` | `uwebsockets`
- **Database adapter**: `prisma+postgresql` (default; `prisma+sqlite` planned)
- **API style**: `code-first` | `schema-first` (prompted when `--apiStyle` is omitted; initial value `code-first`)

Scaffolded apps include a `todo` resource (`GET /v1/todos`, `GET /v1/todos/:id`, `POST /v1/todos`, `PATCH /v1/todos/:id`, `DELETE /v1/todos/:id`) wired via Ports + `@inversifyjs/prisma`, OpenAPI docs at `/docs` via `SwaggerUiProvider`, and request validation via `OpenApiValidationPipe` + `@ValidatedBody()` / `@ValidatedParams()` / `@ValidatedQuery()`.

Planned extensions (same patterns): auth.

## Architecture

```
Recipe (CLI args / prompts)
        │
        ▼
┌───────────────────┐
│ createHttpApp     │  orchestrates file generation
└─────────┬─────────┘
          │
          ├─ composeScaffoldDependencies(catalog, httpAdapter, dbAdapter, apiStyle)
          │     └─ writes package.json (only selected deps)
          │
          ├─ copy static templates (tsconfig, oxlint, oxfmt, gitignore, prisma, docker-compose, …)
          ├─ writeAddResourceSkillFiles(apiStyle)
          │     └─ generateAddResourceSkillSource(apiStyle) → .agents and .claude
          │
          ├─ generateIndexSource() → src/index.ts
          ├─ generatePnpmWorkspaceSource(createPnpmWorkspaceSourceModel(adapter))
          │     └─ pnpm only; allowBuilds + adapter knobs (e.g. blockExoticSubdeps)
          ├─ generateYarnRcSource() → .yarnrc.yml
          │     └─ yarn only; enableScripts: false, nodeLinker: node-modules
          │     └─ package.json dependenciesMeta from createYarnRcSourceModel(adapter, dbAdapter, apiStyle)
          ├─ writeLoggerSourceFiles() → logger factory identifier + container module
          ├─ writeStatusSourceFiles(apiStyle) → status domain, v1 API, builder, controller, container module
          ├─ writeCommonSourceFiles() → shared Builder and Handler interfaces
          ├─ writeTodoSourceFiles(createTodoControllerSourceModel(adapter, apiStyle), apiStyle)
          │     └─ ts-morph TodoController; uwebsockets adds @CaptureRequestValues
          ├─ writeInitializeContainerSourceFile(createInitializeContainerSourceModel(dbAdapter))
          ├─ writeProvideOpenApiSourceFile(createProvideOpenApiSourceModel(apiStyle))
          ├─ schema-first only: writeGenerateApiTypesSourceFile + writeInitialApiTypesSourceFile
          ├─ writeBootstrapSourceFile(createBootstrapSourceModel(adapter))
          │     └─ ts-morph from BootstrapSourceModel
          │
          └─ formatGeneratedProjectSources() → oxfmt over `src/**/*.ts`
                          │
                          ▼
              Post steps (CLI): git init → install → build → initial commit
```

### Source layout

| Path | Role |
|---|---|
| `src/cli/` | citty command + clack prompts / spinners |
| `src/services/` | orchestration (`createHttpApp`), process runners, git, bootstrap writer |
| `src/dependencies/` | Renovate catalog composition (recipe → dep subset) |
| `src/generation/` | Programmatic TS generation (ts-morph + source models) |
| `src/calculations/` | Pure helpers (paths, package.json shape, PM commands) |
| `src/models/` | Shared enums (`HttpAdapter`, `DbAdapter`, `PackageManager`, `ApiStyle`) and options |
| `templates/base/` | Static files + Renovate-tracked version catalogs |

### CLI stack

- **citty**: arg parsing, `--help` / `--version` from `defineCommand` args. Prefer adding options here so help stays auto-generated.
- **@clack/prompts**: interactive selects + progress spinners (`start` / `stop` / `error` / `cancel` per step).
- Do **not** use consola for help text; citty owns usage rendering.

## Dependency management (critical)

Scaffolded apps must **not** receive every possible dependency. Versions live in a catalog; recipes select names; composition resolves versions.

### Catalog (Renovate source of truth)

`templates/base/package.json` is a **private dependency catalog**, not the generated app's package.json.

- Lists **all** possible runtime + tooling deps with pinned versions
- Renovate's npm manager updates it automatically (`/(^|/)package\.json$/`)
- `uWebSockets.js` GitHub pin is covered by existing Renovate custom manager in `.github/renovate.json`

`templates/base/package-managers.json` pins `npm` / `pnpm` versions for the generated `packageManager` field (jsonata custom manager in renovate config).

`templates/base/yarn-berry.json` pins the Yarn Berry version written to the generated `packageManager` field (`yarn@<version>`). Corepack uses that field; Yarn Classic 1.x will refuse to run until Corepack is enabled. Renovate tracks it against [yarnpkg/berry GitHub releases](https://github.com/yarnpkg/berry/releases) (`github-releases` + `extractVersion` `@yarnpkg/cli/<version>`). Do **not** put yarn back in `package-managers.json` — the npm `yarn` package is Yarn Classic 1.x.

### Recipe specs

`src/dependencies/models/HttpAdapterDependencySpecs.ts` and `ApiStyleDependencySpecs.ts`:

- `BASE_DEPENDENCY_NAMES` / `BASE_DEV_DEPENDENCY_NAMES` — always installed
- `BASE_BUILT_DEPENDENCY_NAMES` / `HTTP_ADAPTER_DEPENDENCY_SPECS` / `DB_ADAPTER_DEPENDENCY_SPECS` / `API_STYLE_DEPENDENCY_SPECS` — per-adapter or per-API-style package **names** only; optional `builtDependencies` lists packages that need install-time scripts (Yarn `package.json` `dependenciesMeta.built`; also pnpm `allowBuilds`). `esbuild` is allow-listed for the Prisma 8 CLI and, in schema-first apps, for `tsx`.

`composeScaffoldDependencies(catalog, httpAdapter, dbAdapter, apiStyle)` picks catalog versions for base + selected HTTP adapter, DB adapter, and API style only. Schema-first adds `@inversifyjs/open-api-2-typescript` and `tsx`.

### Adding a new optional feature (e.g. validator) or DB adapter

1. Add package versions to `templates/base/package.json` (catalog)
2. Add a feature/adapter spec listing package names (`HTTP_ADAPTER_DEPENDENCY_SPECS` / `DB_ADAPTER_DEPENDENCY_SPECS` / `API_STYLE_DEPENDENCY_SPECS`)
3. Extend the recipe / CLI option (`DbAdapter` enum / `HTTP_ADAPTERS` / `API_STYLES`)
4. Call composition when building generated `package.json`
5. Add unit tests that assert **included** and **excluded** packages

Never hardcode versions in TypeScript source — Renovate would miss them.

## Templates vs generated code

### Static templates (`templates/base/`)

Copied (sometimes renamed) into the target app:

| Template | Generated path | Notes |
|---|---|---|
| `.gitignore.template` | `.gitignore` | **Must** use `.template` suffix in repo |
| `tsconfig.json` | `tsconfig.json` | Extends `@inversifyjs/foundation-typescript-config`; `src` → `dist`; `emitDecoratorMetadata` |
| `oxlint.config.ts.template` | `oxlint.config.ts` | **Must** use `.template` suffix in repo. Extends `@inversifyjs/foundation-oxlint-config` and ignores `src/generated/**` |
| `oxfmt.config.ts.template` | `oxfmt.config.ts` | Same rename pattern. Re-exports `@inversifyjs/foundation-oxfmt-config` |
| `.env.example` | `.env.example` / `.env` | Includes `DATABASE_URL` for Postgres, `LOG_LEVELS`, and optional `DEV_PROFILER_ENABLED` (default `false`) |
| `docker-compose.yml` | `docker-compose.yml` | PostgreSQL service |
| `prisma.config.ts.template` | `prisma.config.ts` | Prisma 8 config (`prisma/config` and `@prisma/orm-postgres/config`) |
| `prisma/` | `prisma/` | `contract.prisma` with the Todo model, initial migration, its contract snapshot and the `db` ref |
| _(none — generated)_ | `.agents/skills/add-resource/SKILL.md` and `.claude/skills/add-resource/SKILL.md` | `generateAddResourceSkillSource(apiStyle)` writes the matching recipe skill to both discovery locations |
| `package.json` | _(not copied)_ | Catalog only |
| `package-managers.json` | _(not copied)_ | npm / pnpm catalog only |
| `yarn-berry.json` | _(not copied)_ | Yarn Berry version catalog |

Two API recipes:

- **Code first** (default, `--apiStyle code-first`): OpenAPI models are decorated TypeScript classes. Controllers and builders use those classes as types and `toSchema(Class)`. No `openapi-2-typescript`, no `src/generated/api`.
- **Schema first** (`--apiStyle schema-first`): models are JSON Schema objects (`TodoSchemaV1.ts` exporting `todoSchemaV1: OpenApi3Dot2SchemaObject`). `provideOpenApi` seeds them as `components.schemas`. Controllers `$ref` `#/components/schemas/<Name>` and import TypeScript types from `src/generated/api`. The chicken-and-egg cycle is solved by scaffolding explicit object type aliases for the stock schemas, then `generate:api` (`new Container()` + `provideOpenApi` + `transformOpenApiToTypeScript`, formatted with `oxfmt`) overwrites them without loading runtime app config. Aliases are not `any`, because type-aware oxlint ignores `src/generated/**` and would still flag `any` at controller use sites. Builders serialize domain `Date` values to ISO strings.

Prisma 8 has no generated client. `prisma contract emit` reads `prisma/contract.prisma` and writes `contract.json` and `contract.d.ts` to `src/generated/prisma`. `initializeContainer.ts` imports `contract.json` (hence `module: ESNext` and `resolveJsonModule` in the template `tsconfig.json`), so `tsc` copies it into `dist/generated/prisma`. Gitignore only `src/generated/prisma/` so schema-first API stubs can be committed. Scripts: code-first `build` is `prisma contract emit && tsc`; schema-first `build` is `prisma contract emit && tsx src/app/scripts/generateApiTypes.ts && tsc` plus `generate:api`. `db:migrate` emits the contract first, because `prisma db migrate` needs it and a fresh clone does not have it. Import `Contract` and `Models` from `generated/prisma/contract.d.js`.

The files under `templates/base/prisma/migrations` are generated. When `contract.prisma` changes, scaffold an app, delete its `prisma/migrations`, run `prisma contract emit`, `prisma migration plan --name init` and `prisma db migrate` on an empty database, and copy the resulting `prisma/migrations` back. The `db` ref (`app/refs/db.json`) must be included: `prisma migration plan` starts from it, and without it the first migration of a user would create the `Todo` table again. That ref only advances when `prisma db migrate` runs locally, never in CI, so the `add-resource` skill always plans with `--from <latest migration>`.

Generated (not copied from templates):

| Generated path | Source |
|---|---|
| `src/index.ts` | `generateIndexSource()` — top-level `await bootstrap()` |
| `pnpm-workspace.yaml` | `generatePnpmWorkspaceSource(createPnpmWorkspaceSourceModel(adapter))` — **pnpm only**; `allowBuilds` + adapter knobs |
| `.yarnrc.yml` | `generateYarnRcSource()` — **yarn only**; `enableScripts: false`, `nodeLinker: node-modules`. Selected `builtDependencies` go in generated `package.json` `dependenciesMeta` (Yarn rejects that field in `.yarnrc.yml`) |
| `src/app/scripts/initializeContainer.ts` | `generateInitializeContainerSource(createInitializeContainerSourceModel(dbAdapter))` — exported `initializeContainer` |
| `src/app/scripts/provideOpenApi.ts` | `generateProvideOpenApiSource(createProvideOpenApiSourceModel(apiStyle))` — builds `SwaggerUiProvider` and calls `provide(container)`; schema-first seeds `components.schemas` |
| `src/app/scripts/generateApiTypes.ts` | schema-first only — `new Container()` + `provideOpenApi` + `transformOpenApiToTypeScript`, writes `src/generated/api/index.ts` |
| `src/generated/api/index.ts` | schema-first only — initial explicit type aliases for the stock schemas, overwritten by `generate:api` |
| `.agents/skills/add-resource/SKILL.md` and `.claude/skills/add-resource/SKILL.md` | `generateAddResourceSkillSource(apiStyle)` |
| `src/app/scripts/bootstrap.ts` | `generateBootstrapSource(createBootstrapSourceModel(adapter))` |
| `src/logger/models/loggerFactoryIdentifier.ts` | Factory service identifier |
| `src/logger/containerModules/LoggerContainerModule.ts` | Binds `(context: string) => Logger` → `ConsoleLogger` |
| `src/status/domain/models/Status.ts` | Domain interface |
| `src/status/api/models/StatusV1.ts` | code-first: `GET /v1/status` response class and OpenAPI schema |
| `src/status/api/models/StatusSchemaV1.ts` | schema-first: `statusSchemaV1` JSON Schema |
| `src/status/api/builders/StatusV1FromStatusBuilder.ts` | Maps domain `Status` to `StatusV1` |
| `src/status/api/controllers/StatusController.ts` | `generateStatusControllerSource()` — `GET /v1/status` → `{ status: 'ok' }` |
| `src/status/adapter/inversify/containerModules/StatusContainerModule.ts` | Binds controller and `StatusV1FromStatusBuilder` |
| `src/common/domain/modules/Builder.ts` | Shared `Builder<TInput, TOutput>` mapping contract |
| `src/common/domain/modules/Handler.ts` | Shared `Handler<TInput, TOutput>` use-case contract |
| `src/todo/domain/models/Todo.ts` | Domain interface (camelCase timestamps) |
| `src/todo/application/ports/TodoPersistencePort.ts` | Persistence port |
| `src/todo/application/models/todoPersistencePortIdentifier.ts` | Port service identifier |
| `src/todo/application/handlers/CreateTodoUseCaseHandler.ts` | Create-todo use case |
| `src/todo/application/handlers/DeleteTodoUseCaseHandler.ts` | Soft-delete-todo use case |
| `src/todo/application/handlers/GetTodoUseCaseHandler.ts` | Get-todo use case |
| `src/todo/application/handlers/ListTodosUseCaseHandler.ts` | List-todos use case |
| `src/todo/application/handlers/UpdateTodoUseCaseHandler.ts` | Update-todo use case |
| `src/todo/api/models/TodoV1.ts` | code-first: `GET/POST/PATCH /v1/todos` response class and OpenAPI schema |
| `src/todo/api/models/CreateTodoV1RequestBody.ts` | code-first: `POST /v1/todos` body class and OpenAPI schema |
| `src/todo/api/models/PaginatedTodosV1Response.ts` | code-first: `GET /v1/todos` response class and OpenAPI schema |
| `src/todo/api/models/UpdateTodoV1RequestBody.ts` | code-first: `PATCH /v1/todos/:id` body class and OpenAPI schema |
| `src/todo/api/models/TodoSchemaV1.ts` | schema-first: `todoSchemaV1` JSON Schema |
| `src/todo/api/models/CreateTodoV1RequestBodySchema.ts` | schema-first: create-todo JSON Schema |
| `src/todo/api/models/PaginatedTodosV1ResponseSchema.ts` | schema-first: list-todos JSON Schema (`items` `$ref`s `TodoV1`) |
| `src/todo/api/models/UpdateTodoV1RequestBodySchema.ts` | schema-first: update-todo JSON Schema |
| `src/todo/api/builders/TodoV1FromTodoBuilder.ts` | Maps domain `Todo` to `TodoV1` |
| `src/todo/api/controllers/TodoController.ts` | `generateTodoControllerSource(createTodoControllerSourceModel(adapter))` — `GET /v1/todos`, `GET /v1/todos/:id`, `POST /v1/todos`, `PATCH /v1/todos/:id`, `DELETE /v1/todos/:id`; uwebsockets adds `@CaptureRequestValues` on POST and PATCH so `@ValidatedBody` can still read method/url/headers/(params) after the body is consumed, and `@SetHeader('Content-Type', 'application/json')` on JSON replies |
| `src/todo/adapter/prisma/adapters/PrismaTodoPersistenceAdapter.ts` | Prisma port adapter; types create/update values with `CreateInput` / `ScalarUpdateInput` and filters with `optionalFilters`; maps query `deletedAt` and writes `deleted_at` on delete |
| `src/todo/adapter/prisma/models/PrismaTodo.ts` | Names the row type of the Prisma `Todo` model |
| `src/todo/adapter/prisma/builders/TodoFromPrismaTodoBuilder.ts` | Maps Prisma `Todo` to domain `Todo` |
| `src/todo/adapter/inversify/containerModules/TodoContainerModule.ts` | Binds use case handlers, controller, and `TodoV1FromTodoBuilder` |
| `src/todo/adapter/inversify/containerModules/TodoPrismaContainerModule.ts` | Binds port → Prisma adapter and `TodoFromPrismaTodoBuilder` |

**Why `.template` for oxlint/oxfmt configs?**  
Oxlint and oxfmt load the nearest `oxlint.config.*` / `oxfmt.config.*`. If the template keeps a real config under `templates/`, tooling can load it while linting or formatting that directory. Rename on copy. The generated configs extend the published foundation oxc configs, same as other monorepo packages.

**Why `.template` for `.gitignore`?**  
`npm pack` / `pnpm pack` omit files named `.gitignore` (they are treated as ignore files, not package contents). Ship `templates/base/.gitignore.template` and rename on copy so scaffolded apps still get a `.gitignore`.

### Published files

`package.json` `files` is the pack allowlist (`bin`, `lib`, `templates`). A top-level `.npmignore` is **not** applied when `files` is set, so test output must be excluded with `!lib/**/*.spec.*` / `!lib/**/fixtures/**` there. Keep the root `.npmignore` as a fallback if `files` is removed.

This package's own `oxlint.config.ts` also `ignorePatterns: ['templates/**']`, and `.lintstagedrc.json` only lints `src/**/*.ts`.

### Programmatic generation (ts-morph / source models)

Variable TypeScript (decorators, DI wiring, adapters) and recipe-specific config files should be generated from a **source model**, not string templates with `if`s.

`pnpm-workspace.yaml` generation (pnpm only):

- Model factory: `createPnpmWorkspaceSourceModel(httpAdapter)`
- Model: `PnpmWorkspaceSourceModel` (`allowBuilds`, optional `blockExoticSubdeps`, …)
- Printer: `generatePnpmWorkspaceSource()` → `pnpm-workspace.yaml`
- uwebsockets sets `blockExoticSubdeps: false` so git-hosted `uWebSockets.js` can install under pnpm 11+
- Base `allowBuilds` includes `esbuild` (Prisma 8 CLI, `tsx`) and the Prisma 7 packages and `better-sqlite3` required by `@inversifyjs/http-insights`. pnpm 11+ fails the install when a build script is not listed

Container initialization generation:

- Model factory: `createInitializeContainerSourceModel(dbAdapter)`
- Model: `InitializeContainerSourceModel` (`imports`, optional container body)
- Printer: `generateInitializeContainerSource()` → `src/app/scripts/initializeContainer.ts`
- Writer: `writeInitializeContainerSourceFile(projectPath, model)`
- Exports `initializeContainer` and `AppConfig` so bootstrap and `provideOpenApi` share the same container

OpenAPI provider generation:

- Model factory: `createProvideOpenApiSourceModel(apiStyle)`
- Printer: `generateProvideOpenApiSource(model)` → `src/app/scripts/provideOpenApi.ts`
- `provideOpenApi(container)` constructs `SwaggerUiProvider` (`/docs`), calls `provide(container)`, and returns the provider
- Schema-first seeds `components.schemas` from JSON schema modules so controllers can `$ref` them. `provide()` keeps those entries (`mergeOpenApiTypeSchema` skips a name that already exists).

Bootstrap generation:

- Specs: `HTTP_ADAPTER_BOOTSTRAP_SPECS` — per-adapter imports, options, listen statements
- Model factory: `createBootstrapSourceModel(httpAdapter)`
- Model: `BootstrapSourceModel` (`imports`, `adapter`, `applicationType`, `listenStatements`)
- Printer: `generateBootstrapSource()` → `src/app/scripts/bootstrap.ts`
- Writer: `writeBootstrapSourceFile(projectPath, model)`
- Entry: `generateIndexSource()` → `src/index.ts` uses top-level `await bootstrap()`

TodoController generation:

- Model factory: `createTodoControllerSourceModel(httpAdapter, apiStyle)`
- Model: `TodoControllerSourceModel` (`imports`, `apiTypeImports`, `openApiSchemaBindingKind`, `methodCaptureRequestValues`, `methodHeaders`)
- Printer: `generateTodoControllerSource()` → `src/todo/api/controllers/TodoController.ts`
- Code-first binds request/response schemas with `toSchema(Class)`. Schema-first uses `$ref: '#/components/schemas/<Name>'` and imports types from `src/generated/api`.
- uwebsockets sets `@CaptureRequestValues` on POST and PATCH only (the endpoints that read the body). Capturing `url` also captures query, which the adapter needs to rebuild the URL. GET and DELETE do not consume the body, so they do not need the decorator.
- uwebsockets sets `@SetHeader('Content-Type', 'application/json')` on JSON-returning endpoints (`POST`, `GET`, `PATCH`). `_replyJson` does not set that header. `DELETE` returns 204 No Content and does not need it.

Generated app scripts always include:

1. Exported `async initializeContainer(): Promise<Container>` that loads config, `LoggerContainerModule` (ConsoleLogger factory whose `logTypes` come from `LOG_LEVELS`), `PrismaContainerModule` (for `prisma+postgresql`), `StatusContainerModule`, and todo modules
2. Exported `provideOpenApi(container)` that registers `SwaggerUiProvider` (`/docs`) and returns the populated provider
3. Exported `async function bootstrap(): Promise<void>` that builds the selected adapter, calls `provideOpenApi`, installs `OpenApiValidationPipe` + `InversifyValidationErrorFilter`, and listens via the bound logger factory. When `DEV_PROFILER_ENABLED` is true, it dynamically imports `@inversifyjs/http-insights`, calls `HttpInsightsProvider.provide(container)`, and passes `instrumentation: [insightsProvider.getEventSink()]` to the adapter (same wiring as `http-openapi-example`). The flag is optional and defaults to false.

`@inversifyjs/logger` and `winston` are base dependencies (ConsoleLogger factory bound from `LOG_LEVELS`).
`@inversifyjs/http-core` is a base dependency (for `@Controller` / `@Get` / `@Post` on scaffolded controllers).
`@inversifyjs/http-insights` is a base dependency. It still runs on Prisma 7 with its own SQLite database, so scaffolded apps install both Prisma versions. Bootstrap loads it only when `DEV_PROFILER_ENABLED` is true. pnpm `allowBuilds` and Yarn `dependenciesMeta` allow `better-sqlite3`, the native addon that package imports.
`@inversifyjs/http-open-api` is a base dependency (OpenAPI 3.2 decorators + `SwaggerUiProvider` via `/v3Dot2`).
`@inversifyjs/open-api-types` is a base dependency. Code-first `toSchema()` callbacks and schema-first JSON schemas need `OpenApi3Dot2SchemaObject` installed directly, because published `@inversifyjs/http-open-api` lists that package as a devDependency.
`@inversifyjs/open-api-validation`, `@inversifyjs/http-validation`, `ajv`, and `ajv-formats` are base dependencies (OpenAPI-driven request validation; pipe from `/v3Dot2`).
`reflect-metadata` is a base dependency. It is a peer dependency of `@inversifyjs/container`, and Yarn does not install peers, so apps crash at startup without it.
`@inversifyjs/prisma` is a DB-adapter dependency (binds the Prisma client via `PrismaContainerModule`).

Scaffolded TypeScript 7 config extends `@inversifyjs/foundation-typescript-config/tsconfig.base.esm.json` (which enables `experimentalDecorators`) and sets `emitDecoratorMetadata` (required by `@inversifyjs/http-open-api` schema inference). Tooling matches other monorepo packages: `oxfmt`, `oxlint`, `oxlint-tsgolint`, and the foundation oxc configs. Generated `package.json` scripts are `oxfmt --write ./src` and `oxlint ./src`.

`createHttpApp` formats all generated `src/**/*.ts` with oxfmt (options aligned with `@inversifyjs/foundation-oxfmt-config`) before returning, so the initial commit lands oxfmt-clean sources without a separate format step. Formatting happens before install, so the CLI does not load the generated `oxfmt.config.ts`.

Listen APIs differ by adapter (Express `app.listen`, Fastify `await app.listen`, Hono `serve`, uWebSockets callback `app.listen`). Keep those differences in `HTTP_ADAPTER_BOOTSTRAP_SPECS`, not in the printer.

To extend bootstrap later (more container modules, pipes, controllers):

1. Add generators for the new source files (like status / todo)
2. Extend `createInitializeContainerSourceModel` imports + `initializeContainerBodyStatements`
3. Keep HTTP adapter printing in `generateBootstrapSource`
4. Avoid forking full file templates per adapter combination

### Status resource layout

```
src/status/
  domain/models/Status.ts
  api/controllers/StatusController.ts
  api/builders/StatusV1FromStatusBuilder.ts
  api/models/StatusV1.ts            # code-first
  api/models/StatusSchemaV1.ts      # schema-first
  adapter/inversify/containerModules/StatusContainerModule.ts
```

### Todo resource layout (Ports + Adapters)

```
src/common/domain/modules/Builder.ts
src/common/domain/modules/Handler.ts
src/todo/
  domain/models/Todo.ts
  application/ports/TodoPersistencePort.ts
  application/models/todoPersistencePortIdentifier.ts
  application/handlers/CreateTodoUseCaseHandler.ts
  application/handlers/DeleteTodoUseCaseHandler.ts
  application/handlers/GetTodoUseCaseHandler.ts
  application/handlers/ListTodosUseCaseHandler.ts
  application/handlers/UpdateTodoUseCaseHandler.ts
  api/controllers/TodoController.ts
  api/builders/TodoV1FromTodoBuilder.ts
  api/models/TodoV1.ts                              # code-first
  api/models/CreateTodoV1RequestBody.ts             # code-first
  api/models/PaginatedTodosV1Response.ts            # code-first
  api/models/UpdateTodoV1RequestBody.ts             # code-first
  api/models/TodoSchemaV1.ts                        # schema-first
  api/models/CreateTodoV1RequestBodySchema.ts       # schema-first
  api/models/PaginatedTodosV1ResponseSchema.ts      # schema-first
  api/models/UpdateTodoV1RequestBodySchema.ts       # schema-first
  adapter/prisma/adapters/PrismaTodoPersistenceAdapter.ts
  adapter/prisma/builders/TodoFromPrismaTodoBuilder.ts
  adapter/prisma/models/PrismaTodo.ts
  adapter/inversify/containerModules/TodoContainerModule.ts
  adapter/inversify/containerModules/TodoPrismaContainerModule.ts
```

Domain models (`Status`, `Todo`, and any resource added later) must be interfaces, not classes.

`TodoPersistencePort` keeps HTTP and application code independent of Prisma so future DB adapters can bind a different implementation. Lookups use `findOne(query)` (not `findById`). Use case handlers own flow such as `deletedAt: null` and return domain data (`Todo | undefined` when missing). Controllers map HTTP to handler input, map `undefined` to `NotFoundHttpResponse`, and map domain values to versioned API models. The Prisma adapter maps handler queries to `optionalFilters`, because Prisma 8 rejects `undefined` in `where`, and types its values with `CreateInput` / `ScalarUpdateInput` instead of anonymous object types.

## Post-scaffold pipeline

Owned by `createHttpCommand` (spinners per step):

1. Create project files (`createHttpApp`)
2. `git init` (soft-fail if git missing)
3. Install with selected package manager (Yarn scaffolds assume Corepack is enabled so `packageManager: yarn@<berry>` is honored)
4. `build` (`tsc`, plus `generate:api` when schema-first)
5. Initial commit (soft-fail if git identity missing)

Package manager commands: `getInstallCommand` / `getBuildCommand` + `runCommandInvocation`.

## Package name normalization

`resolvePackageName` → `normalizePackageName`:

- lowercase
- invalid npm characters → `-`
- strip leading/trailing separators
- max 214 chars
- fallback `app` if empty

Use `path.isAbsolute` in tests (not `startsWith('/')`).

## Testing

Follow [unit testing guidelines](../../../../../docs/testing/unit-testing.md).

```bash
pnpm run --filter @inversifyjs/create-http test:unit
pnpm run --filter @inversifyjs/create-http test:integration
pnpm run --filter @inversifyjs/create-http lint
pnpm run --filter @inversifyjs/create-http build
```

The `add-resource` skill also has an opt-in Promptfoo evaluation. It creates disposable Express/PostgreSQL apps for **both API styles** (`code-first` and `schema-first`), runs the matching generated skill against a simple resource and a relational aggregate in each recipe, then inspects the generated files for the requested contract, architectural boundaries, domain interfaces (not classes), and recipe-specific API modeling (`@OasSchema` / `toSchema` vs JSON schemas / `$ref` / `src/generated/api`). The agent runs the generated app's normal validation inside its provider sandbox; the host-side assertions never execute model-modified project scripts. The evaluation is intentionally separate from the normal test suite because it invokes an external coding model.

The default coding agent is OpenCode (`opencode:sdk`). Swap agents with `EVAL_AGENT=opencode|codex|cursor`. OpenCode needs the OpenCode CLI plus its configured model credentials. Codex needs an OpenAI/Codex key. Cursor needs `CURSOR_API_KEY`. Codex uses `danger-full-access` so the run is not blocked by Ubuntu 24.04 `bwrap` AppArmor restrictions; isolation is the disposable workspace.

```bash
pnpm run --filter @inversifyjs/create-http eval:skill:add-resource
EVAL_AGENT=codex pnpm run --filter @inversifyjs/create-http eval:skill:add-resource
EVAL_AGENT=cursor pnpm run --filter @inversifyjs/create-http eval:skill:add-resource
```

GitHub Actions: `Evaluate create-http add-resource skill` (`workflow_dispatch`). Choose environment `notaphplover` (must match the actor) and `eval_agent` `opencode|codex|cursor`. The job checks the mapped environment secret is present (`CURSOR_API_KEY` for Cursor, `OPENAI_API_KEY` for Codex, `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` for OpenCode), then uploads `evals/add-resource/results/` except Promptfoo's local `.promptfoo` database. The Cursor provider is `providers/cursorProvider.mjs`; do not wrap it in a YAML `id`. Cursor uses `settingSources: []` so it does not inherit this monorepo's skill catalog, tells the agent to read `.agents/skills/add-resource/SKILL.md` in the disposable workspace, and counts `skill-used` only when that workspace copy (or the `.claude` twin) is read.

Important coverage areas:

- Dependency composition includes only the selected adapter (exact versions against a fixture catalog)
- Bootstrap generation (default + extra body statements)
- Generated package.json shape / adapter membership / `packageManager` prefix — not catalog version pins (Renovate owns those)
- Yarn scaffolds write `.yarnrc.yml` (`enableScripts: false`, `nodeLinker: node-modules`), `package.json` `dependenciesMeta` from selected `builtDependencies`, and `packageManager` starts with `yarn@`
- Help text includes citty-defined options (`renderUsage`)
- Generated apps contain identical `add-resource` skills for agents using the shared `.agents` convention and Claude's `.claude` convention, and the skill content matches the selected API style
- CLI integration (`createHttpCommand.int.spec.ts`): under `tmp/test/createHttpCommand/{npm|yarn|pnpm}/`, scaffold every HTTP adapter × DB adapter into a per-package-manager monorepo, install dependencies once at that root, then build each member and assert compiled `dist/` outputs exist

## Codecov

Package is registered in root `codecov.yml` as `@inversifyjs/create-http` with path `packages/framework/http/tools/create-http`. Keep `@vitest/coverage-v8` for `test:coverage`.

## Common tasks

### Add a new HTTP adapter option

1. Extend the `HttpAdapter` enum + `HTTP_ADAPTERS`
2. Add versions to catalog `templates/base/package.json`
3. Add entry in `HTTP_ADAPTER_DEPENDENCY_SPECS`
4. Add entry in `HTTP_ADAPTER_BOOTSTRAP_SPECS` (adapter class, options, listen statements)
5. Add compose + bootstrap generation tests (include selected / exclude others)

### Change a scaffolded tooling version

Edit `templates/base/package.json`, `package-managers.json`, or `yarn-berry.json`. Prefer letting Renovate open the PR.

### Local smoke run

```bash
pnpm run --filter @inversifyjs/create-http build
node packages/framework/http/tools/create-http/bin/create-inversify-http.js /tmp/demo-app --pm pnpm --adapter express
node packages/framework/http/tools/create-http/bin/create-inversify-http.js /tmp/demo-app-schema --pm pnpm --adapter express --apiStyle schema-first
```

## Important constraints

- Generated apps use **published** versions (`5.4.8`, etc.), never `workspace:*`
- Catalog versions must satisfy the peer ranges of the **published** foundation configs, or `npm install` fails with `ERESOLVE` (pnpm and Yarn only warn). `@inversifyjs/foundation-oxfmt-config@0.2.1` only accepts `oxfmt` `0.80.x`, so Renovate holds the catalog `oxfmt` there. Drop that rule in `.github/renovate.json` once the catalog has a later config version, which accepts any `0.x` from `0.80.0`
- Express scaffold targets **Express 5** (`@inversifyjs/http-express`), not express-v4
- uWebSockets uses GitHub dependency: `github:uNetworking/uWebSockets.js#v…`
- Hono Node hosting needs `@hono/node-server` in addition to `hono`
- Keep CLI help declarative via citty args
- Prefer composition + source models over combinatorial static templates
