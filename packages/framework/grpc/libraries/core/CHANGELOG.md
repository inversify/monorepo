# @inversifyjs/grpc-core

## 1.0.4

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.
- Updated dependencies
  - @inversifyjs/common@2.0.3
  - @inversifyjs/framework-core@2.2.4
  - @inversifyjs/logger@2.0.2
  - @inversifyjs/prototype-utils@0.2.3
  - @inversifyjs/reflect-metadata-utils@1.5.2
  - inversify@8.3.1

## 1.0.3

### Patch Changes

Await thenables returned by gRPC service registration instead of native `Promise` instances only.
- Updated dependencies
  - @inversifyjs/framework-core@2.2.3

## 1.0.2

### Patch Changes

- Parity version.
- Updated dependencies
  - @inversifyjs/framework-core@2.2.2
  - @inversifyjs/logger@2.0.1
  - @inversifyjs/prototype-utils@0.2.2
  - @inversifyjs/reflect-metadata-utils@1.5.1
  - inversify@8.2.4

## 1.0.1

### Patch Changes

- Fixed error filter setup to allow error filter override.
- Updated dependencies
  - @inversifyjs/framework-core@2.2.1

## 1.0.0

### Major Changes

Added `@inversifyjs/grpc-core`, with `@Service` and `@RPC` metadata discovery, `InversifyGrpcAdapter`, `GrpcError` classes for every gRPC status code, and `@Call`, `@Callback` and `createCustomParameterDecorator` parameter decorators that run pipes. Unary and client-streaming methods return their response, so interceptor transforms reach the client.

### Patch Changes

- Updated dependencies
  - @inversifyjs/framework-core@2.2.0
