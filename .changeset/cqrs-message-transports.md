---
"@inversifyjs/framework-cqrs": minor
---

`@Command` and `@Event` now take a `transports` option, with the same syntax as the handler decorators. It routes the message with no handler, so a process that only publishes needs no handler. These routes only send: a transport never receives messages for them. There is no default, and the sync transport ignores them. A destination also declared by one of the message's handlers is sent to once. `provide()` throws `"X" cannot be routed both as a command and as an event` when a class declaring transports on one decorator is handled as, or declares transports as, the other kind.

Breaking change for transport authors: `TransportProvider.initialize()` takes a third argument, the `MessageRouteConfig` list of routes declared on `@Command` and `@Event`. `HandlerConfig` now extends the new exported `MessageRouteConfig`.
