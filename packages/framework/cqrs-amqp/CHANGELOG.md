# @inversifyjs/framework-cqrs-amqp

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
