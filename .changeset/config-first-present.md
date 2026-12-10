---
"@inversifyjs/config": major
"@inversifyjs/config-dotenv": major
"@inversifyjs/config-yaml": major
---

Added `firstPresent` to take the first config source that produces a value. `ConfigSource.load` may return `undefined` when a source has nothing to read, and `ConfigContainerModule` rejects that result. `envFile` and `yamlFile` return `undefined` when no file is found.
