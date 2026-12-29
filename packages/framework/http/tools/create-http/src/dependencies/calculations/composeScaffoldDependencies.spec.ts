import { beforeAll, describe, expect, it } from 'vitest';

import { ApiStyle } from '../../models/ApiStyle.js';
import { DbAdapter } from '../../models/DbAdapter.js';
import { HttpAdapter } from '../../models/HttpAdapter.js';
import { type DependencyCatalog } from '../models/DependencyCatalog.js';
import { composeScaffoldDependencies } from './composeScaffoldDependencies.js';

describe(composeScaffoldDependencies, () => {
  let catalogFixture: DependencyCatalog;

  beforeAll(() => {
    catalogFixture = {
      dependencies: {
        '@hono/node-server': '2.0.12',
        '@inversifyjs/config': '1.0.0',
        '@inversifyjs/config-dotenv': '1.0.0',
        '@inversifyjs/http-core': '5.4.8',
        '@inversifyjs/http-express': '5.4.8',
        '@inversifyjs/http-fastify': '5.4.8',
        '@inversifyjs/http-hono': '5.4.8',
        '@inversifyjs/http-insights': '0.4.0',
        '@inversifyjs/http-open-api': '5.4.8',
        '@inversifyjs/http-uwebsockets': '5.4.8',
        '@inversifyjs/http-validation': '5.4.8',
        '@inversifyjs/logger': '2.0.0',
        '@inversifyjs/open-api-types': '2.0.0',
        '@inversifyjs/open-api-validation': '3.5.2',
        '@inversifyjs/prisma': '2.0.0',
        '@prisma/orm-family-sql': '8.0.1',
        '@prisma/orm-framework': '8.0.1',
        '@prisma/orm-postgres': '8.0.1',
        '@prisma/orm-target-postgres': '8.0.1',
        '@prisma/orm-toolchain': '8.0.1',
        ajv: '8.20.0',
        'ajv-formats': '3.0.1',
        express: '5.2.1',
        fastify: '5.11.0',
        hono: '4.12.34',
        inversify: '8.2.3',
        pg: '8.23.0',
        'reflect-metadata': '0.2.2',
        'temporal-polyfill': '1.0.9',
        'uWebSockets.js': 'github:uNetworking/uWebSockets.js#v20.69.0',
        winston: '3.19.0',
        zod: '4.4.3',
      },
      devDependencies: {
        '@inversifyjs/foundation-oxfmt-config': '0.2.0',
        '@inversifyjs/foundation-oxlint-config': '0.2.0',
        '@inversifyjs/foundation-typescript-config': '0.2.0',
        '@inversifyjs/open-api-2-typescript': '0.2.0',
        '@types/express': '5.0.6',
        '@types/node': '24.13.3',
        '@types/pg': '8.23.1',
        dotenv: '17.4.2',
        oxfmt: '0.75.0',
        oxlint: '1.90.0',
        'oxlint-tsgolint': '7.0.2005',
        prisma: '8.0.1',
        tsx: '4.23.13',
        typescript: '7.0.2',
      },
    };
  });

  describe('having the express adapter and prisma+postgresql', () => {
    describe('when called', () => {
      let result: ReturnType<typeof composeScaffoldDependencies>;

      beforeAll(() => {
        result = composeScaffoldDependencies(
          catalogFixture,
          HttpAdapter.express,
          DbAdapter.prismaPostgresql,
          ApiStyle.codeFirst,
        );
      });

      it('should include express and prisma postgresql dependencies', () => {
        expect(result.dependencies).toStrictEqual({
          '@inversifyjs/config': '1.0.0',
          '@inversifyjs/config-dotenv': '1.0.0',
          '@inversifyjs/http-core': '5.4.8',
          '@inversifyjs/http-express': '5.4.8',
          '@inversifyjs/http-insights': '0.4.0',
          '@inversifyjs/http-open-api': '5.4.8',
          '@inversifyjs/http-validation': '5.4.8',
          '@inversifyjs/logger': '2.0.0',
          '@inversifyjs/open-api-types': '2.0.0',
          '@inversifyjs/open-api-validation': '3.5.2',
          '@inversifyjs/prisma': '2.0.0',
          '@prisma/orm-family-sql': '8.0.1',
          '@prisma/orm-framework': '8.0.1',
          '@prisma/orm-postgres': '8.0.1',
          '@prisma/orm-target-postgres': '8.0.1',
          '@prisma/orm-toolchain': '8.0.1',
          ajv: '8.20.0',
          'ajv-formats': '3.0.1',
          express: '5.2.1',
          inversify: '8.2.3',
          pg: '8.23.0',
          'reflect-metadata': '0.2.2',
          'temporal-polyfill': '1.0.9',
          winston: '3.19.0',
          zod: '4.4.3',
        });
        expect(result.devDependencies).toMatchObject({
          '@inversifyjs/foundation-oxfmt-config': '0.2.0',
          '@inversifyjs/foundation-oxlint-config': '0.2.0',
          '@inversifyjs/foundation-typescript-config': '0.2.0',
          '@types/express': '5.0.6',
          '@types/pg': '8.23.1',
          dotenv: '17.4.2',
          oxfmt: '0.75.0',
          oxlint: '1.90.0',
          'oxlint-tsgolint': '7.0.2005',
          prisma: '8.0.1',
          typescript: '7.0.2',
        });
        expect(result.devDependencies).not.toHaveProperty('eslint');
        expect(result.devDependencies).not.toHaveProperty('prettier');
        expect(result.devDependencies).not.toHaveProperty(
          '@inversifyjs/open-api-2-typescript',
        );
        expect(result.devDependencies).not.toHaveProperty('tsx');
        expect(result.dependencies).not.toHaveProperty('fastify');
        expect(result.dependencies).not.toHaveProperty('hono');
        expect(result.dependencies).not.toHaveProperty(
          '@inversifyjs/http-fastify',
        );
      });
    });
  });

  describe('having the hono adapter and prisma+postgresql', () => {
    describe('when called', () => {
      let result: ReturnType<typeof composeScaffoldDependencies>;

      beforeAll(() => {
        result = composeScaffoldDependencies(
          catalogFixture,
          HttpAdapter.hono,
          DbAdapter.prismaPostgresql,
          ApiStyle.codeFirst,
        );
      });

      it('should include hono, node-server, and prisma without express types', () => {
        expect(result.dependencies).toStrictEqual({
          '@hono/node-server': '2.0.12',
          '@inversifyjs/config': '1.0.0',
          '@inversifyjs/config-dotenv': '1.0.0',
          '@inversifyjs/http-core': '5.4.8',
          '@inversifyjs/http-hono': '5.4.8',
          '@inversifyjs/http-insights': '0.4.0',
          '@inversifyjs/http-open-api': '5.4.8',
          '@inversifyjs/http-validation': '5.4.8',
          '@inversifyjs/logger': '2.0.0',
          '@inversifyjs/open-api-types': '2.0.0',
          '@inversifyjs/open-api-validation': '3.5.2',
          '@inversifyjs/prisma': '2.0.0',
          '@prisma/orm-family-sql': '8.0.1',
          '@prisma/orm-framework': '8.0.1',
          '@prisma/orm-postgres': '8.0.1',
          '@prisma/orm-target-postgres': '8.0.1',
          '@prisma/orm-toolchain': '8.0.1',
          ajv: '8.20.0',
          'ajv-formats': '3.0.1',
          hono: '4.12.34',
          inversify: '8.2.3',
          pg: '8.23.0',
          'reflect-metadata': '0.2.2',
          'temporal-polyfill': '1.0.9',
          winston: '3.19.0',
          zod: '4.4.3',
        });
        expect(result.devDependencies).not.toHaveProperty('@types/express');
        expect(result.devDependencies).not.toHaveProperty(
          '@inversifyjs/open-api-2-typescript',
        );
        expect(result.devDependencies).not.toHaveProperty('tsx');
        expect(result.devDependencies).toMatchObject({
          dotenv: '17.4.2',
          prisma: '8.0.1',
        });
      });
    });
  });

  describe('having the express adapter, prisma+postgresql, and schema-first', () => {
    describe('when called', () => {
      let result: ReturnType<typeof composeScaffoldDependencies>;

      beforeAll(() => {
        result = composeScaffoldDependencies(
          catalogFixture,
          HttpAdapter.express,
          DbAdapter.prismaPostgresql,
          ApiStyle.schemaFirst,
        );
      });

      it('should include openapi-2-typescript, open-api-types, and tsx', () => {
        expect(result.dependencies).toMatchObject({
          '@inversifyjs/open-api-types': '2.0.0',
        });
        expect(result.devDependencies).toMatchObject({
          '@inversifyjs/open-api-2-typescript': '0.2.0',
          tsx: '4.23.13',
        });
      });
    });
  });
});
