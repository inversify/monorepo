---
"@inversifyjs/framework-cqrs-amqp": minor
---

Event handlers can use the AMQP 1.0 transport. `Amqp1Dot0CommandHandler` is renamed to `Amqp1Dot0MessageHandler`, and transport errors mention messages instead of commands. Message types published to the same address share one params object, so a message routed there through several types is published once.
