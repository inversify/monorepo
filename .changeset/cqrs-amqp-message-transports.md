---
"@inversifyjs/framework-cqrs-amqp": minor
---

`Amqp1Dot0TransportDeclaration` can be declared on `@Command` and `@Event`, so a publisher needs no handler. The transport sends through those routes and never opens a receiver for them, even with `listenersEnabled`. A destination declared both on a message and on one of its handlers is sent to once.
