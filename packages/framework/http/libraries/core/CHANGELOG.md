# @inversifyjs/http-core

## 5.10.2

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.
- Updated dependencies
  - @inversifyjs/common@2.0.3
  - @inversifyjs/framework-core@2.2.4
  - @inversifyjs/http-instrumentation-core@5.10.2
  - @inversifyjs/logger@2.0.2
  - @inversifyjs/prototype-utils@0.2.3
  - @inversifyjs/reflect-metadata-utils@1.5.2
  - inversify@8.3.1

## 5.10.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/framework-core@2.2.3
  - @inversifyjs/http-instrumentation-core@5.10.1

## 5.10.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-instrumentation-core@5.10.0

## 5.9.3

### Patch Changes

- Fixed http adapter to not to log anything when logger options are set to `false`
- Updated dependencies
  - @inversifyjs/http-instrumentation-core@5.9.3

## 5.9.2

### Patch Changes

- Parity version.
- Updated dependencies
  - @inversifyjs/common@2.0.2
  - @inversifyjs/framework-core@2.2.2
  - @inversifyjs/http-instrumentation-core@5.9.2
  - @inversifyjs/logger@2.0.1
  - @inversifyjs/prototype-utils@0.2.2
  - @inversifyjs/reflect-metadata-utils@1.5.1
  - inversify@8.2.4

## 5.9.1

### Patch Changes

- Fixed error filter setup to allow error filter override.
- Updated dependencies
  - @inversifyjs/framework-core@2.2.1
  - @inversifyjs/http-instrumentation-core@5.9.1

## 5.9.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-instrumentation-core@5.9.0

## 5.8.0

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-instrumentation-core@5.8.0

## 5.7.0

### Minor Changes

Add optional HTTP instrumentation sinks. Event types and the sink live in `@inversifyjs/http-instrumentation-core`. Adapters emit pipeline events only when at least one sink is configured. The Express 5 adapter also records native middleware, and the Express 5, Fastify, Hono, and uWebSockets adapters record request and response headers and status.

### Patch Changes

- Updated dependencies
  - @inversifyjs/http-instrumentation-core@5.7.0

## 5.6.3

No changes in this release.

## 5.6.2

### Patch Changes

Added `applyPipeList`, which runs a pipe list on one handler parameter. `InversifyHttpAdapter` now uses it instead of its own copy.
Added `InversifyServerAdapter`, the shared server registry and build lifecycle. `InversifyHttpAdapter` now extends it, and each HTTP adapter still installs global middleware on its own stack.
- Updated dependencies
  - @inversifyjs/framework-core@2.2.0

## 5.6.1

No changes in this release.

## 5.6.0

### Minor Changes

- Added the `@Discriminated` decorator for discriminator-based error filter matching.
- Re-exported `Discriminated` from `@inversifyjs/http-core`.
- Added `getErrorDiscriminatorMetadata` calculation that reads own discriminator metadata only.
- Updated `getErrorFilterForError` and `setErrorFilterToErrorFilterMap` to support discriminator-based error lookup, checking each constructor level's own discriminators before its type filter so more specific handlers win.

### Patch Changes

- Updated dependencies
  - @inversifyjs/framework-core@2.1.0

## 5.5.3

## 5.5.2

## 5.5.1

## 5.5.0

### Minor Changes

- Updated `RouteParams` with a mandatory `handleError` property so adapters can route failures happening outside the middleware list through the route error filters.
- Updated `RouterParams` with a mandatory `target` property and `RouteParams` with a mandatory `methodKey` property so adapters can resolve adapter-specific route metadata.

## 5.4.8

## 5.4.7

## 5.4.6

## 5.4.5

### Patch Changes

- Updated `InversifyHttpAdapter` to properly handle route post handler middlewares before global post handler middlewares

## 5.4.4

## 5.4.3

## 5.4.2

## 5.4.1

## 5.4.0

### Minor Changes

- Updated `CustomParameterDecoratorHandlerOptions.getHeaders` with better return type

## 5.3.0

### Minor Changes

Added `getMethod` and `getUrl` methods to `CustomParameterDecoratorHandlerOptions` interface (and by extension `CustomNativeParameterDecoratorHandlerOptions`). These methods allow custom parameter decorators to access the HTTP method and request URL in a framework-agnostic way.
Export `getControllerMethodParameterMetadataList` function and `ControllerMethodParameterMetadata` type from the public API.

### Patch Changes

- Updated `InversifyHttpAdapter` to properly await for custom decorator params

## 5.2.0

## 5.1.1

## 5.1.0

### Minor Changes

- Added `createRouteValueMetadataUtils`
- Added `createRouteValueMetadataUtils`.
- Added `routeValueMetadata`.
- Added `routeValueMetadataSymbol`.

## 5.0.1

## 5.0.0

### Major Changes

- Updated packages to be ESM only
- Updated inversify peer dependency to `8.x`

### Patch Changes

- Updated dependencies
  - inversify@8.1.0
  - @inversifyjs/framework-core@2.0.0
  - @inversifyjs/logger@2.0.0
  - @inversifyjs/prototype-utils@0.2.1

## 4.10.2

## 4.10.1

### Patch Changes

- Updated `InversifyHttpAdapter` to properly apply global interceptor handlers

## 4.10.0

### Minor Changes

Update HttpAdapter with optional TParams generic

## 4.9.1

### Patch Changes

- Renamed misleading `httpServerServiceIdentifier` to `httpApplicationServiceIdentifier`

## 4.9.0

### Minor Changes

- Added `httpServerServiceIdentifier`
- Updated `InversifyHttpAdapter.build` to inject http server

## 4.8.1

### Patch Changes

- Updated adapters to rely on non abstract build
- Updated dependencies
  - inversify@7.10.7

## 4.8.0

### Minor Changes

- Updated adapter with `id` property

### Patch Changes

- Updated dependencies
  - inversify@7.10.5

## 4.7.0

### Minor Changes

- Added `SuccessHttpResponse`

## 4.6.0

### Minor Changes

- Updated HTTP adapter with `_sendBodySeparator`

### Patch Changes

Add support for custom native parameter decorators

## 4.5.0

### Minor Changes

- Updated `CustomParameterDecoratorHandler` with options param
- Added `ControllerOptions`
- Added `ControllerResponse`
- Added `isHttpResponseSymbol`
- Updated `InversifyHttpAdapter.applyGlobalMiddleware` to allow passing service identifiers

## 4.4.0

### Minor Changes

- Updated `ControllerOptions` with optional `priority`
  Added `handleMiddlewareList`

### Patch Changes

- Updated `InversifyHttpAdapter.useGlobalPipe` to avoid applying pipes after build
  Updated header metadata to be an object

## 4.3.0

## 4.2.0

### Minor Changes

- Updated `HttpResponse` with optional headers

## 4.1.0

### Minor Changes

Updated `InversifyHttpAdapter` with protected `_logger`

### Patch Changes

- Updated `InversifyHttpAdapter._getBody` with missing response param

## 4.0.0

### Major Changes

- Updated `ErrorHttpResponse` without `is`.
- Updated `SuccessHttpResponse` without `is`.
- Updated `ErrorHttpResponse` based classes constructors with `body` and `message` params:

Before:

```ts
throw new BadRequestHttpResponse('Error message', undefined, {
  cause: new Error(),
});
```

After:

```ts
throw new BadRequestHttpResponse(
  { message: 'my http body content' },
  'Error message',
  {
    cause: new Error(),
  },
);
```

### Minor Changes

- Updated InversifyHttpAdapter with default `ErrorHttpResponse` ErrorFilter

## 3.3.0

### Minor Changes

- Updated `HttpAdapter` to build controller routes on top of parent controller class metadata, allowing route extension

### Patch Changes

- Updated dependencies
  - @inversifyjs/prototype-utils@0.1.3
  - inversify@7.10.4

## 3.2.0

### Patch Changes

- Updated dependencies
  - inversify@7.10.3

## 3.1.0

## 3.0.1

### Patch Changes

- Updated dependencies
  - @inversifyjs/reflect-metadata-utils@1.4.1
  - @inversifyjs/framework-core@1.0.1
  - inversify@7.10.2

## 3.0.0

## 2.0.0

### Minor Changes

- Added `ApplyMiddleware` decorator
- Added `AlreadyReportedHttpResponse`
- Added `ContentDifferentHttpResponse`
- Added `ConflictHttpResponse`
- Added `BadRequestHttpResponse`
- Added `BadGatewayHttpResponse`
- Added `Controller` decorator
- Added `All` decorator
- Added `AcceptedHttpResponse`
- Added `Body` decorator
- Added `CreatedHttpResponse`
- Added `CatchError` decorator
- Added `Delete` decorator
- Added `buildNormalizedPath`
- Added `createCustomParameterDecorator`
- Added `Cookies` decorator
- Added `ErrorHttpResponse`
- Added `ForbiddenHttpResponse`
- Added `GatewayTimeoutHttpResponse`
- Added `Get` decorator
- Added `getControllerMetadataList`
- Added `getControllerMethodMetadataList`
- Added `GoneHttpResponse`
- Added `Head` decorator
- Added `Headers` decorator
- Added `HttpResponse` decorator
- Added `HttpStatusCode` decorator
- Added `HttpVersionNotSupportedHttpResponse`
- Added `InsufficientStorageHttpResponse`
- Added `InternalServerErrorHttpResponse`
- Added `InversifyHttpAdapter`
- Added `isHttpResponse`
- Added `LoopDetectedHttpResponse`
- Added `MethodNotAllowedHttpResponse`
- Added `MiddlewarePhase`
- Added `MultiStatusHttpResponse`
- Added `Next` decorator
- Added `NoContentHttpResponse`
- Added `NonAuthoritativeInformationHttpResponse`
- Added `NotAcceptableHttpResponse`
- Added `NotFoundHttpResponse`
- Added `NotImplementedHttpResponse`
- Added `OkHttpResponse`
- Added `Options` decorator
- Added `Params` decorator
- Added `PartialContentHttpResponse`
- Added `Patch` decorator
- Added `PaymentRequiredHttpResponse`
- Added `Post` decorator
- Added `Put` decorator
- Added `Query` decorator
- Added `Request` decorator
- Added `RequestMethodParameterType`
- Added `RequestMethodType`
- Added `ResetContentHttpResponse`
- Added `Response` decorator
- Added `ServiceUnavailableHttpResponse`
- Added `SetHeader` decorator
- Added `StatusCode` decorator
- Added `UnauthorizedHttpResponse`
- Added `UnprocessableEntityHttpResponse`
- Added `UseErrorFilter` decorator
- Added `UseGuard` decorator
- Added `UseInterceptor` decorator
- Added `CatchErrorOptions` type
- Added `ControllerMetadata` type
- Added `ControllerMethodMetadata` type
- Added `ErrorFilter` type
- Added `Guard` type
- Added `HttpAdapterOptions` type
- Added `Interceptor` type
- Added `InterceptorTransformObject` type
- Added `Middleware` type
- Added `MiddlewareHandler` type
- Added `Pipe` type
- Added `PipeMetadata` type
- Added `RequestHandler` type
- Added `RequiredOptions` type
- Added `RouteParamOptions` type
- Added `RouteParams` type
- Added `RouterParams` type

### Patch Changes

- Updated dependencies
  - @inversifyjs/framework-core@1.0.0
  - @inversifyjs/logger@1.1.0
