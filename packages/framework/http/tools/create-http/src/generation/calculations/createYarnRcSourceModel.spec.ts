import { beforeAll, describe, expect, it } from 'vitest';

import { ApiStyle } from '../../models/ApiStyle.js';
import { DbAdapter } from '../../models/DbAdapter.js';
import { HttpAdapter } from '../../models/HttpAdapter.js';
import { type YarnRcSourceModel } from '../models/YarnRcSourceModel.js';
import { createYarnRcSourceModel } from './createYarnRcSourceModel.js';

describe(createYarnRcSourceModel, () => {
  describe('having the express adapter and prisma+postgresql', () => {
    describe('when called', () => {
      let result: YarnRcSourceModel;

      beforeAll(() => {
        result = createYarnRcSourceModel(
          HttpAdapter.express,
          DbAdapter.prismaPostgresql,
          ApiStyle.codeFirst,
        );
      });

      it('should include prisma built dependencies without http adapter entries', () => {
        expect(result).toStrictEqual({
          dependenciesMeta: {
            '@prisma/engines': {
              built: true,
            },
            '@scarf/scarf': {
              built: true,
            },
            'better-sqlite3': {
              built: true,
            },
            esbuild: {
              built: true,
            },
            prisma: {
              built: true,
            },
          },
        });
      });
    });
  });

  describe('having the uwebsockets adapter and prisma+postgresql', () => {
    describe('when called', () => {
      let result: YarnRcSourceModel;

      beforeAll(() => {
        result = createYarnRcSourceModel(
          HttpAdapter.uwebsockets,
          DbAdapter.prismaPostgresql,
          ApiStyle.codeFirst,
        );
      });

      it('should include prisma and uWebSockets.js built dependencies', () => {
        expect(result).toStrictEqual({
          dependenciesMeta: {
            '@prisma/engines': {
              built: true,
            },
            '@scarf/scarf': {
              built: true,
            },
            'better-sqlite3': {
              built: true,
            },
            esbuild: {
              built: true,
            },
            prisma: {
              built: true,
            },
            'uWebSockets.js': {
              built: true,
            },
          },
        });
      });
    });
  });

  describe('having the express adapter, prisma+postgresql, and schema-first', () => {
    describe('when called', () => {
      let result: YarnRcSourceModel;

      beforeAll(() => {
        result = createYarnRcSourceModel(
          HttpAdapter.express,
          DbAdapter.prismaPostgresql,
          ApiStyle.schemaFirst,
        );
      });

      it('should include esbuild among built dependencies', () => {
        expect(result.dependenciesMeta).toMatchObject({
          esbuild: {
            built: true,
          },
          prisma: {
            built: true,
          },
        });
      });
    });
  });
});
