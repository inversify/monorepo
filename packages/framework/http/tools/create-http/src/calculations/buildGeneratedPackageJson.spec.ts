import { beforeAll, describe, expect, it } from 'vitest';

import { ApiStyle } from '../models/ApiStyle.js';
import { DbAdapter } from '../models/DbAdapter.js';
import { PackageManager } from '../models/PackageManager.js';
import { buildGeneratedPackageJson } from './buildGeneratedPackageJson.js';

describe(buildGeneratedPackageJson, () => {
  describe('having a package name, package manager, and dependency maps', () => {
    describe('when called with prisma+postgresql', () => {
      let result: unknown;

      beforeAll(() => {
        result = buildGeneratedPackageJson(
          'demo-app',
          PackageManager.pnpm,
          '11.18.0',
          {
            inversify: '8.2.3',
          },
          {
            typescript: '6.0.3',
          },
          DbAdapter.prismaPostgresql,
          ApiStyle.codeFirst,
        );
      });

      it('should return a package.json with scripts, packageManager, and dependencies', () => {
        expect(result).toStrictEqual({
          dependencies: {
            inversify: '8.2.3',
          },
          devDependencies: {
            typescript: '6.0.3',
          },
          name: 'demo-app',
          packageManager: 'pnpm@11.18.0',
          private: true,
          scripts: {
            build: 'prisma contract emit && tsc',
            'db:generate': 'prisma contract emit',
            'db:migrate': 'prisma contract emit && prisma db migrate',
            format: 'oxfmt --write ./src',
            lint: 'oxlint ./src',
            serve: 'node ./dist/index.js',
          },
          type: 'module',
          version: '0.1.0',
        });
      });
    });
  });

  describe('having yarn dependenciesMeta', () => {
    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = buildGeneratedPackageJson(
          'demo-app',
          PackageManager.yarn,
          '4.18.0',
          {
            inversify: '8.2.3',
          },
          {
            typescript: '6.0.3',
          },
          DbAdapter.prismaPostgresql,
          ApiStyle.codeFirst,
          {
            prisma: {
              built: true,
            },
          },
        );
      });

      it('should include dependenciesMeta in the generated package.json', () => {
        expect(result).toMatchObject({
          dependenciesMeta: {
            prisma: {
              built: true,
            },
          },
          packageManager: 'yarn@4.18.0',
        });
      });
    });
  });

  describe('having prisma+postgresql and schema-first', () => {
    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = buildGeneratedPackageJson(
          'demo-app',
          PackageManager.pnpm,
          '11.18.0',
          {
            inversify: '8.2.3',
          },
          {
            typescript: '6.0.3',
          },
          DbAdapter.prismaPostgresql,
          ApiStyle.schemaFirst,
        );
      });

      it('should include generate:api and run it before tsc', () => {
        expect(result).toMatchObject({
          scripts: {
            build:
              'prisma contract emit && tsx src/app/scripts/generateApiTypes.ts && tsc',
            'generate:api': 'tsx src/app/scripts/generateApiTypes.ts',
          },
        });
      });
    });
  });
});
