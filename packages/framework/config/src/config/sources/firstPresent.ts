import { type ConfigObject } from '../models/ConfigObject.js';
import { type ConfigSource } from '../models/ConfigSource.js';
import { InversifyConfigError } from '../models/InversifyConfigError.js';

export function firstPresent(sources: readonly ConfigSource[]): ConfigSource {
  return {
    async load(): Promise<ConfigObject> {
      for (const source of sources) {
        const config: ConfigObject | undefined = await Promise.resolve(
          source.load(),
        );

        if (config !== undefined) {
          return config;
        }
      }

      throw new InversifyConfigError('No config source produced a value');
    },
  };
}
