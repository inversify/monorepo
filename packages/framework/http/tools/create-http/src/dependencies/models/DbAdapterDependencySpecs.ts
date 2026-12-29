import { DbAdapter } from '../../models/DbAdapter.js';
import { type AdapterDependencySpec } from './HttpAdapterDependencySpecs.js';

/**
 * Per-database-adapter dependency names. Versions are resolved from the
 * Renovate-tracked dependency catalog (`templates/base/package.json`).
 */
export const DB_ADAPTER_DEPENDENCY_SPECS: Record<
  DbAdapter,
  AdapterDependencySpec
> = {
  [DbAdapter.prismaPostgresql]: {
    // Dependency of the Prisma CLI.
    builtDependencies: ['esbuild'],
    dependencies: [
      '@inversifyjs/prisma',
      // @prisma/orm-postgres expects apps to install its platform packages.
      '@prisma/orm-family-sql',
      '@prisma/orm-framework',
      '@prisma/orm-postgres',
      '@prisma/orm-target-postgres',
      '@prisma/orm-toolchain',
      'pg',
      'temporal-polyfill',
    ],
    devDependencies: ['@types/pg', 'dotenv', 'prisma'],
  },
};
