import { afterAll, beforeAll, describe, expect, it, vitest } from 'vitest';

import { type ConfigObject } from '../models/ConfigObject.js';
import { InversifyConfigError } from '../models/InversifyConfigError.js';
import { firstPresent } from './firstPresent.js';

describe(firstPresent, () => {
  describe('having a present source followed by another source', () => {
    describe('when called', () => {
      let configFixture: ConfigObject;
      let laterLoadMock: () => ConfigObject;
      let result: ConfigObject | undefined;

      beforeAll(async () => {
        configFixture = { PORT: '3000' };
        laterLoadMock = vitest.fn();

        result = await firstPresent([
          {
            load: () => configFixture,
          },
          {
            load: laterLoadMock,
          },
        ]).load();
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should return the first config', () => {
        expect(result).toBe(configFixture);
      });

      it('should not load later sources', () => {
        expect(laterLoadMock).not.toHaveBeenCalled();
      });
    });
  });

  describe('having an abstaining source followed by a present source', () => {
    describe('when called', () => {
      let configFixture: ConfigObject;
      let result: ConfigObject | undefined;

      beforeAll(async () => {
        configFixture = { PORT: '3000' };

        result = await firstPresent([
          {
            load: () => undefined,
          },
          {
            async load(): Promise<ConfigObject> {
              return configFixture;
            },
          },
        ]).load();
      });

      it('should return the first present config', () => {
        expect(result).toBe(configFixture);
      });
    });
  });

  describe('having a source that returns an empty object', () => {
    describe('when called', () => {
      let result: ConfigObject | undefined;

      beforeAll(async () => {
        result = await firstPresent([
          {
            load: () => ({}),
          },
        ]).load();
      });

      it('should return the empty object', () => {
        expect(result).toStrictEqual({});
      });
    });
  });

  describe('having sources that abstain', () => {
    describe('when called', () => {
      let result: unknown;

      beforeAll(async () => {
        try {
          await firstPresent([
            {
              load: () => undefined,
            },
            {
              async load(): Promise<undefined> {
                return undefined;
              },
            },
          ]).load();
        } catch (error: unknown) {
          result = error;
        }
      });

      it('should throw an InversifyConfigError', () => {
        expect(result).toBeInstanceOf(InversifyConfigError);
      });
    });
  });

  describe('having no sources', () => {
    describe('when called', () => {
      let result: unknown;

      beforeAll(async () => {
        try {
          await firstPresent([]).load();
        } catch (error: unknown) {
          result = error;
        }
      });

      it('should throw an InversifyConfigError', () => {
        expect(result).toBeInstanceOf(InversifyConfigError);
      });
    });
  });

  describe('having a source that throws', () => {
    describe('when called', () => {
      let errorFixture: Error;
      let laterLoadMock: () => ConfigObject;
      let result: unknown;

      beforeAll(async () => {
        errorFixture = new Error('read failed');
        laterLoadMock = vitest.fn();

        try {
          await firstPresent([
            {
              load(): ConfigObject {
                throw errorFixture;
              },
            },
            {
              load: laterLoadMock,
            },
          ]).load();
        } catch (error: unknown) {
          result = error;
        }
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should throw that error', () => {
        expect(result).toBe(errorFixture);
      });

      it('should not load later sources', () => {
        expect(laterLoadMock).not.toHaveBeenCalled();
      });
    });
  });
});
