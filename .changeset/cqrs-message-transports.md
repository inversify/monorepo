---
"@inversifyjs/framework-cqrs": minor
---

`@Command` and `@Event` now take a `transports` option, with the same syntax as the handler decorators. It says where the message is sent, so a process that only publishes needs no handler. For each transport a message declares, its handlers' declarations on that transport only receive: a handler can consume from another destination than the one the message is published to, such as a queue bound to an exchange. On other transports, messages are sent where their handlers declare them, as before. Classes sharing an identifier count as one message. Message declarations never receive, have no default, and the sync transport ignores them. `provide()` throws `"X" cannot be routed both as a command and as an event` when a class declaring transports on one decorator is handled as, or declares transports as, the other kind.

Breaking change for transport authors: `TransportProvider.initialize()` takes a third argument, the `MessageRouteConfig` list of routes to send through. `HandlerConfig` entries are now only routes to receive from. `HandlerConfig` extends the new exported `MessageRouteConfig`.
