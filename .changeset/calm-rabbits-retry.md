---
"@inversifyjs/framework-cqrs-amqp": minor
---

- Added `sendRetry` to `Amqp1Dot0TransportProviderOptions` to retry failed sends. By default only failures the peer certainly did not accept are retried.
- Added `onSendFailure` to `Amqp1Dot0TransportProviderOptions`. It receives every message the transport gives up.
- Added `Amqp1Dot0SendError`. Failed sends reject with it, and its `reason` and `inDoubt` say how the send failed.
- Added a `drainTimeout` option to `Amqp1Dot0TransportProvider.close()`. It waits up to that long for pending sends and retries before closing the connections, and gives up the sends still pending at the deadline.
