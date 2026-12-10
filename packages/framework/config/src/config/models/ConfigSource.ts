import { type ConfigObject } from './ConfigObject.js';

export interface ConfigSource {
  load(): ConfigObject | undefined | Promise<ConfigObject | undefined>;
}
