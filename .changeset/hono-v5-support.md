---
"@inversifyjs/http-hono": major
---

Updated `InversifyHonoHttpAdapter` to support `hono@5`. `hono@4` is no longer supported.

- Updated `hono` peer dependency to `^5.0.2`. See the [Hono v5 migration guide](https://hono.dev/docs/guides/migrating-to-v5) for the changes it brings.
- Updated `InversifyHonoHttpAdapter` to reply with an empty body when a controller returns `undefined`, since `c.json(undefined)` now throws.
