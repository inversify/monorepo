# @inversifyjs/framework-core

## 2.2.4

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.
- Updated dependencies
  - @inversifyjs/common@2.0.3
  - @inversifyjs/reflect-metadata-utils@1.5.2
  - inversify@8.3.1

## 2.2.3

### Patch Changes

Await thenables returned by server adapter binding instead of native `Promise` instances only.

## 2.2.2

### Patch Changes

- Parity version.
- Updated dependencies
  - @inversifyjs/reflect-metadata-utils@1.5.1
  - inversify@8.2.4

## 2.2.1

### Patch Changes

- Parity version

## 2.2.0

### Minor Changes

Added `applyPipeList`, which runs a pipe list on one handler parameter. `InversifyHttpAdapter` now uses it instead of its own copy.
Added `InversifyServerAdapter`, the shared server registry and build lifecycle. `InversifyHttpAdapter` now extends it, and each HTTP adapter still installs global middleware on its own stack.

## 2.1.0

### Minor Changes

- Added the `@Discriminated` decorator for discriminator-based error filter matching.
- Re-exported `Discriminated` from `@inversifyjs/http-core`.
- Added `getErrorDiscriminatorMetadata` calculation that reads own discriminator metadata only.
- Updated `getErrorFilterForError` and `setErrorFilterToErrorFilterMap` to support discriminator-based error lookup, checking each constructor level's own discriminators before its type filter so more specific handlers win.

## 2.0.0

### Major Changes

- Updated packages to be ESM only
- Updated inversify peer dependency to `8.x`

### Patch Changes

- Updated dependencies
  - inversify@8.1.0

## 1.0.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/reflect-metadata-utils@1.4.1
  - inversify@7.10.2

## 1.0.0

### Minor Changes

- Adds decorators for middleware (`ApplyMiddleware`) and guards (`UseGuard`).
- Defines models and utilities for Guards, Interceptor, Middleware, Pipes, and their metadata.
- Provides utilities to explore and build class/method-level middleware, guard and interceptor lists.
- Exports key types and enums such as `MiddlewarePhase`, `ApplyMiddlewareOptions`, `Guard`, `Interceptor`, `Pipe`, `PipeMetadata`, and typeguard utilities.
- Add CatchError decorator.
- Add UseErrorFilter decorator.
