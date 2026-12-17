---
"@inversifyjs/framework-cqrs": minor
---

Event handlers now take a `transports` option, like command handlers, and default to the sync transport. Events go through transport providers: `EventBus.send()` still returns `void`, and logs any failure instead of throwing. With the sync transport, each handler failure is logged as soon as it happens. That includes an event with no route, which used to throw `No handler found for event X`. Event failure logs now read `Event X failed on transport "...": ...` instead of `Event handler failed for X: ...`, and a logger that throws is ignored.

Breaking changes for transport authors and metadata readers: `CommandHandlerConfig` is renamed to `HandlerConfig`, with `message` in place of `command`, `TransportProvider.send()` takes a message, and `EventHandlerMetadata.transports` is required.

The sync transport now starts every handler at once, for commands as well as events. For a command it waits for all of them, and throws the single failure or an `AggregateError` when several fail. It routes by the type the bus selected, so a class carrying both a command and an event identifier reaches the handlers of the bus it was sent on. Its errors mention messages: `No handler found for message X`, `Handler for message X does not implement handle`. `provide()` throws when a class is handled both as a command and as an event, or when a command and an event share an identifier. A class a transport sends without local handlers goes to the bus its `@Command` or `@Event` decorator names, or to both buses when it has neither.
