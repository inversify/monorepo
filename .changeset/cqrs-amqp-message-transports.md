---
"@inversifyjs/framework-cqrs-amqp": minor
---

`Amqp1Dot0TransportDeclaration` can be declared on `@Command` and `@Event`, so a publisher needs no handler. The transport sends through the routes `CqrsProvider` gives it and receives from handler routes only, so a message can be published to an exchange and consumed from a queue bound to it. The transport never opens a receiver for a message declaration, even with `listenersEnabled`. A destination declared both on a message and on one of its handlers is sent to once. `Amqp1Dot0TransportProvider.initialize()` takes the routes to send through as its third argument.
