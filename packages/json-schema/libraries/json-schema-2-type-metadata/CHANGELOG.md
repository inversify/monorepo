# @inversifyjs/json-schema-2-type-metadata

## 0.4.2

### Patch Changes

Publish with a provenance attestation signed by the GitHub Actions trusted publisher.
- Updated dependencies
  - @inversifyjs/json-schema-type-metadata@0.3.2
  - @inversifyjs/json-schema-utils@0.5.2

## 0.4.1

### Patch Changes

- Parity version.
- Updated dependencies
  - @inversifyjs/json-schema-type-metadata@0.3.1
  - @inversifyjs/json-schema-utils@0.5.1

## 0.4.0

### Minor Changes

- Added `prefixItems`, `minItems`, and `maxItems` support to `ArrayTypeMetadata` so JSON Schema tuple arrays become TypeScript unions of possible tuple lengths.

### Patch Changes

- Updated dependencies
  - @inversifyjs/json-schema-type-metadata@0.3.0

## 0.3.1

### Patch Changes

- Updated metadata parse flow with literal type intersection algorithm.
- Updated metadata parse flow with non titled type simplification algorithm.

## 0.3.0

### Minor Changes

Unify TypeMetadata nodes that share an id when they denote the same type, and keep throwing when that id names two different types.

## 0.2.0

### Minor Changes

- Added optional `dynamicScopeEntries` to `TransformJsonSchemaContext`.
- Added `TransformJsonSchemaContext`.
- Added `transformJsonSchema`.

### Patch Changes

- Updated dependencies
  - @inversifyjs/json-schema-utils@0.5.0
  - @inversifyjs/json-schema-type-metadata@0.2.0
