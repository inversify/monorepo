# @inversifyjs/http-instrumentation-core

## 5.10.2

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.
- Updated dependencies
  - @inversifyjs/common@2.0.3
  - @inversifyjs/framework-core@2.2.4

## 5.10.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/framework-core@2.2.3

## 5.10.0

### Minor Changes

- Updated started events with HttpInstrumentationService.

## 5.9.3

No changes in this release.

## 5.9.2

### Patch Changes

- Parity version.
- Updated dependencies
  - @inversifyjs/common@2.0.2
  - @inversifyjs/framework-core@2.2.2

## 5.9.1

### Patch Changes

- Parity version
- Allowed `EventSink.emit` to return a promise.
- Updated dependencies
  - @inversifyjs/framework-core@2.2.1

## 5.9.0

### Minor Changes

- Exposed extra instrumentation types.

## 5.8.0

No changes in this release.

## 5.7.0

### Minor Changes

Add optional HTTP instrumentation sinks. Event types and the sink live in `@inversifyjs/http-instrumentation-core`. Adapters emit pipeline events only when at least one sink is configured. The Express 5 adapter also records native middleware, and the Express 5, Fastify, Hono, and uWebSockets adapters record request and response headers and status.
