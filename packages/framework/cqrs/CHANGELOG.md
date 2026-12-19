# @inversifyjs/framework-cqrs

## 0.2.0

### Minor Changes

`@Command` and `@Event` now take a `transports` option, with the same syntax as the handler decorators. It says where the message is sent, so a process that only publishes needs no handler. For each transport a message declares, its handlers' declarations on that transport only receive: a handler can consume from another destination than the one the message is published to, such as a queue bound to an exchange. On other transports, messages are sent where their handlers declare them, as before. Classes sharing an identifier count as one message. Message declarations never receive, have no default, and the sync transport ignores them. `provide()` throws `"X" cannot be routed both as a command and as an event` when a class declaring transports on one decorator is handled as, or declares transports as, the other kind.

Breaking change for transport authors: `TransportProvider.initialize()` takes a third argument, the `MessageRouteConfig` list of routes to send through. `HandlerConfig` entries are now only routes to receive from. `HandlerConfig` extends the new exported `MessageRouteConfig`.

## 0.1.0

### Minor Changes

Event handlers now take a `transports` option, like command handlers, and default to the sync transport. Events go through transport providers: `EventBus.send()` still returns `void`, and logs any failure instead of throwing. With the sync transport, each handler failure is logged as soon as it happens. That includes an event with no route, which used to throw `No handler found for event X`. Event failure logs now read `Event X failed on transport "...": ...` instead of `Event handler failed for X: ...`, and a logger that throws is ignored.

Breaking changes for transport authors and metadata readers: `CommandHandlerConfig` is renamed to `HandlerConfig`, with `message` in place of `command`, `TransportProvider.send()` takes a message, and `EventHandlerMetadata.transports` is required.

The sync transport now starts every handler at once, for commands as well as events. For a command it waits for all of them, and throws the single failure or an `AggregateError` when several fail. It routes by the type the bus selected, so a class carrying both a command and an event identifier reaches the handlers of the bus it was sent on. Classes sharing an identifier are one message: sending any of them reaches every handler registered for any of them, on each handler's transport, once per destination. A class sent without local handlers by an extra transport also joins its identifier. Its errors mention messages: `No handler found for message X`, `Handler for message X does not implement handle`. `provide()` throws when a class is handled both as a command and as an event, or when a command and an event share an identifier. A class a transport sends without local handlers goes to the bus its `@Command` or `@Event` decorator names, or to both buses when it has neither.

## 0.0.2

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.
- Updated dependencies
  - @inversifyjs/common@2.0.3
  - @inversifyjs/logger@2.0.2
  - @inversifyjs/reflect-metadata-utils@1.5.2
  - inversify@8.3.1

## 0.0.1

### Patch Changes

Await thenables returned by sync command handlers instead of native `Promise` instances only.
- Added `CqrsProvider`.
