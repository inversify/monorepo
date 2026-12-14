---
"@inversifyjs/http-hono": patch
---

Updated `InversifyHonoHttpAdapter` so a global middleware can reply by returning a `Response`. `CorsMiddleware` now answers preflight requests when registered with `applyGlobalMiddleware`.
