# @inversifyjs/http-uwebsockets

## 5.10.3

### Patch Changes

- Fixed `@CaptureRequestValues` with `url` or `query` enabled so requests without a query string no longer fail.
- Fixed request URLs without a query string so they no longer end in `?undefined`.
- Updated `InversifyUwebSocketsHttpAdapter` to support getting all route parameters. `@Params()` without a name and `@ValidatedParams()` are now supported.
- Fixed route parameters so they are URL-decoded, as in the other adapters. Requests with malformed encodings get a `400` response. Remove any manual decoding of `@Params()` values.
- Updated dependencies
  - inversify@8.3.1
  - @inversifyjs/http-core@5.10.2
  - @inversifyjs/http-instrumentation-core@5.10.2

## 5.10.2

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.
- Updated dependencies
  - @inversifyjs/http-core@5.10.2
  - @inversifyjs/http-instrumentation-core@5.10.2
  - @inversifyjs/reflect-metadata-utils@1.5.2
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

- Updated dependencies
  - @inversifyjs/http-core@5.9.3
  - @inversifyjs/http-instrumentation-core@5.9.3

## 5.9.2

### Patch Changes

- Parity version.
- Updated dependencies
  - @inversifyjs/http-core@5.9.2
  - @inversifyjs/http-instrumentation-core@5.9.2
  - @inversifyjs/reflect-metadata-utils@1.5.1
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

- Fixed query and urlencoded body keys that also exist on `Object.prototype`, such as `toString` or `constructor`, being parsed into arrays
- Updated dependencies
  - @inversifyjs/http-core@5.6.3

## 5.6.2

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.6.2

## 5.6.1

### Patch Changes

- Updated `InversifyUwebSocketsHttpAdapter` to allow sending http body separator on chunked responses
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

- Resolved `@CaptureRequestValues` options so capturing `url` also captures `query`, which the adapter needs to rebuild the URL.
- Updated dependencies
  - @inversifyjs/http-core@5.5.1

## 5.5.0

### Minor Changes

- Added `RequestTransformer` and `UseRequestTransformers` so routes can run request transformers before middleware, with failures routed through `RouteParams.handleError`.
- Added `CaptureRequestValues` to snapshot selected request values behind a Proxy before any await, with explicit param name lists.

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

- Updated uWebSockets setStatus calls to set the right status code message
- Updated dependencies
  - @inversifyjs/http-core@5.4.5

## 5.4.4

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.4.4

## 5.4.3

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@5.4.3

## 5.4.2

### Patch Changes

- Bumped uwebsocket dependency.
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

- Updated package without unused peer dependency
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
  - @inversifyjs/logger@2.0.0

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

- Updated `InversifyUwebSocketsAdapter` to properly cork stream write operations
- Updated dependencies
  - @inversifyjs/http-core@4.7.0

## 4.6.0

### Minor Changes

- Added `pipeKnownSizeStreamOverResponse`
- Updated HTTP adapter with `_sendBodySeparator`

### Patch Changes

Add support for custom native parameter decorators

- Updated `InversifyUwebSocketsHttpAdapter` to no longer send wrong content lengths on stream responses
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

- Updated dependencies
  - @inversifyjs/http-core@4.3.0

## 4.2.0

### Patch Changes

- Updated `InversifyUwebSocketsHttpAdapter` to improve body parse performance.
- Updated `InversifyUwebSocketsHttpAdapter` body parse flow to properly parse url encoded and plain bodies.
- Updated dependencies
  - @inversifyjs/http-core@4.2.0

## 4.1.0

### Minor Changes

- Added `InversifyUwebSocketsHttpAdapter`
- Added `UwebSocketsHttpAdapterOptions`
- Added `UwebSocketsErrorFilter`
- Added `UwebSocketsGuard`
- Added `UwebSocketsInterceptor`
- Added `UwebSocketsMiddleware`

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-core@4.1.0
