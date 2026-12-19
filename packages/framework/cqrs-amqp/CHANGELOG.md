# @inversifyjs/framework-cqrs-amqp

## 0.4.0

### Minor Changes

`Amqp1Dot0TransportDeclaration` can be declared on `@Command` and `@Event`, so a publisher needs no handler. The transport sends through the routes `CqrsProvider` gives it and receives from handler routes only, so a message can be published to an exchange and consumed from a queue bound to it. The transport never opens a receiver for a message declaration, even with `listenersEnabled`. A destination declared both on a message and on one of its handlers is sent to once. `Amqp1Dot0TransportProvider.initialize()` takes the routes to send through as its third argument.

### Patch Changes

- Updated dependencies
  - @inversifyjs/framework-cqrs@0.2.0

## 0.3.0

### Minor Changes

- Added `sendRetry` to `Amqp1Dot0TransportProviderOptions` to retry failed sends. By default only failures the peer certainly did not accept are retried.
- Added `onSendFailure` to `Amqp1Dot0TransportProviderOptions`. It receives every message the transport gives up, and `close()` waits for it.
- Added `Amqp1Dot0SendError`. Failed sends reject with it, and its `reason` and `inDoubt` say how the send failed. `inDoubt` covers every attempt, not just the last one.
- Added a `drainTimeout` option to `Amqp1Dot0TransportProvider.close()`. It waits up to that long for pending sends and retries before closing the connections, and gives up the sends still pending at the deadline.

## 0.2.0

### Minor Changes

Event handlers can use the AMQP 1.0 transport. `Amqp1Dot0CommandHandler` is renamed to `Amqp1Dot0MessageHandler`, and transport errors mention messages instead of commands. Message types published to the same address share one params object, so a message routed there through several types is published once.

### Patch Changes

- Updated dependencies
  - @inversifyjs/framework-cqrs@0.1.0

## 0.1.1

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.
- Updated dependencies
  - @inversifyjs/common@2.0.3
  - @inversifyjs/framework-cqrs@0.0.2
  - @inversifyjs/logger@2.0.2
  - inversify@8.3.1

## 0.1.0

### Minor Changes

Add `@inversifyjs/framework-cqrs-amqp`, an AMQP 1.0 command transport for `@inversifyjs/framework-cqrs` built on rhea and exposed through the `@inversifyjs/framework-cqrs-amqp/v1Dot0` entry point.

### Patch Changes

- Updated dependencies
  - @inversifyjs/framework-cqrs@0.0.1
