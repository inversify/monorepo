---
"@inversifyjs/http-uwebsockets": patch
---

- Fixed `@CaptureRequestValues` with `url` or `query` enabled so requests without a query string no longer fail.
- Fixed request URLs without a query string so they no longer end in `?undefined`.
- Updated `InversifyUwebSocketsHttpAdapter` to support getting all route parameters. `@Params()` without a name and `@ValidatedParams()` are now supported.
- Fixed route parameters so they are URL-decoded, as in the other adapters. Requests with malformed encodings get a `400` response. Remove any manual decoding of `@Params()` values.
