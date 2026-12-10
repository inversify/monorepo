// Begin-example
import {
  type ConfigSource,
  firstPresent,
  processEnv,
} from '@inversifyjs/config';
import { envFile } from '@inversifyjs/config-dotenv';

export const source: ConfigSource = firstPresent([
  envFile(),
  processEnv({
    pick: ['DATABASE_URL', 'PORT'],
  }),
]);
// End-example
