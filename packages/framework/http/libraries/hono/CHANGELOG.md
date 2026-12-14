# @inversifyjs/http-hono

## 6.0.1

### Patch Changes

Updated `InversifyHonoHttpAdapter` so a global middleware can reply by returning a `Response`. `CorsMiddleware` now answers preflight requests when registered with `applyGlobalMiddleware`.

## 6.0.0

### Major Changes

Updated `InversifyHonoHttpAdapter` to support `hono@5`. `hono@4` is no longer supported.

- Updated `hono` peer dependency to `^5.0.2`. See the [Hono v5 migration guide](https://hono.dev/docs/guides/migrating-to-v5) for the changes it brings.
- Updated `InversifyHonoHttpAdapter` to reply with an empty body when a controller returns `undefined`, since `c.json(undefined)` now throws.

## 5.10.2

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.
- Updated dependencies
  - @inversifyjs/http-core@5.10.2
  - @inversifyjs/http-instrumentation-core@5.10.2
  - inversify@8.3.1

## 5.10.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.10.1
  - @inversifyjs/http-instrumentation-core@5.10.1

## 5.10.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-instrumentation-core@5.10.0
  - @inversifyjs/http-core@5.10.0

## 5.9.3

### Patch Changes

- Fixed http adapter to not to log anything when logger options are set to `false`
- Updated dependencies
  - @inversifyjs/http-core@5.9.3
  - @inversifyjs/http-instrumentation-core@5.9.3

## 5.9.2

### Patch Changes

- Parity version.
- Updated dependencies
  - @inversifyjs/http-core@5.9.2
  - @inversifyjs/http-instrumentation-core@5.9.2
  - inversify@8.2.4

## 5.9.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-instrumentation-core@5.9.1
  - @inversifyjs/http-core@5.9.1

## 5.9.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-instrumentation-core@5.9.0
  - @inversifyjs/http-core@5.9.0

## 5.8.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.8.0
  - @inversifyjs/http-instrumentation-core@5.8.0

## 5.7.0

### Minor Changes

Add optional HTTP instrumentation sinks. Event types and the sink live in `@inversifyjs/http-instrumentation-core`. Adapters emit pipeline events only when at least one sink is configured. The Express 5 adapter also records native middleware, and the Express 5, Fastify, Hono, and uWebSockets adapters record request and response headers and status.

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.7.0
  - @inversifyjs/http-instrumentation-core@5.7.0

## 5.6.3

### Patch Changes

- Fixed urlencoded body keys that also exist on `Object.prototype`, such as `toString` or `constructor`, being parsed into arrays
- Updated dependencies
  - @inversifyjs/http-core@5.6.3

## 5.6.2

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.6.2

## 5.6.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.6.1

## 5.6.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.6.0

## 5.5.3

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.5.3

## 5.5.2

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.5.2

## 5.5.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.5.1

## 5.5.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.5.0

## 5.4.8

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.4.8

## 5.4.7

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.4.7

## 5.4.6

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.4.6

## 5.4.5

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.4.5

## 5.4.4

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.4.4

## 5.4.3

### Patch Changes

- Updated compiled files to no longer rely on tslib
- Updated dependencies
  - @inversifyjs/http-core@5.4.3

## 5.4.2

### Patch Changes

- Updated `InversifyHonoHttpAdapter` to properly handle multiple query params.
- Updated dependencies
  - @inversifyjs/http-core@5.4.2

## 5.4.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.4.1

## 5.4.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.4.0

## 5.3.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.3.0

## 5.2.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.2.0

## 5.1.1

### Patch Changes

- Updated `InversifyHonoHttpAdapter` to no longer apply middlewares to unexpected routes on edge cases.
- Updated dependencies
  - @inversifyjs/http-core@5.1.1

## 5.1.0

### Minor Changes

- Added `createRouteValueMetadataUtils`.

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.1.0

## 5.0.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.0.1

## 5.0.0

### Major Changes

- Updated packages to be ESM only
- Updated inversify peer dependency to `8.x`

### Patch Changes

- Updated dependencies
  - inversify@8.1.0
  - @inversifyjs/http-core@5.0.0

## 4.10.2

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.10.2

## 4.10.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.10.1

## 4.10.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.10.0

## 4.9.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.9.1

## 4.9.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.9.0

## 4.8.1

### Patch Changes

- Updated adapters to rely on non abstract build
- Updated dependencies
  - @inversifyjs/http-core@4.8.1
  - inversify@7.10.7

## 4.8.0

### Minor Changes

- Updated adapter with `id` property

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.8.0
  - inversify@7.10.5

## 4.7.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.7.0

## 4.6.0

### Minor Changes

- Updated HTTP adapter with `_sendBodySeparator`

### Patch Changes

Add support for custom native parameter decorators

- Updated dependencies
  - @inversifyjs/http-core@4.6.0

## 4.5.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.5.0

## 4.4.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.4.0

## 4.3.0

### Patch Changes

- Updated `InversifyHonoHttpAdapter._getBody` to properly handled `text/plain`, `application/x-www-form-urlencoded` and `multipart/form-data` bodies
- Updated dependencies
  - @inversifyjs/http-core@4.3.0

## 4.2.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.2.0

## 4.1.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.1.0

## 4.0.0

### Patch Changes

- Added `HonoErrorFilter` type.
- Added `HonoGuard` type.
- Added `HonoInterceptor` type.
- Updated dependencies
  - @inversifyjs/http-core@4.0.0

## 3.3.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@3.3.0
  - inversify@7.10.4

## 3.2.0

### Minor Changes

- Added `CorsMiddleware`

### Patch Changes

- Updated dependencies
  - inversify@7.10.3
  - @inversifyjs/http-core@3.2.0

## 3.1.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@3.1.0

## 3.0.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@3.0.1
  - inversify@7.10.2

## 3.0.0

### Patch Changes

- @inversifyjs/http-core@3.0.0

## 2.0.0

### Minor Changes

- Added `HonoMiddleware`
- Added `Context` decorator
- Added `InversifyHonoHttpAdapter`

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@2.0.0
