# @inversifyjs/config-dotenv

## 2.0.0

### Major Changes

Added `firstPresent` to take the first config source that produces a value. `ConfigSource.load` may return `undefined` when a source has nothing to read, and `ConfigContainerModule` rejects that result. `envFile` and `yamlFile` return `undefined` when no file is found.

### Patch Changes

- Updated dependencies
  - @inversifyjs/config@2.0.0

## 1.0.2

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.
- Updated dependencies
  - @inversifyjs/config@1.0.2

## 1.0.1

### Patch Changes

- Parity version.
- Updated dependencies
  - @inversifyjs/config@1.0.1

## 1.0.0

### Major Changes

- Added `@inversifyjs/config-dotenv` with an `envFile` config source.

### Patch Changes

- Updated dependencies
  - @inversifyjs/config@1.0.0
