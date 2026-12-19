import { afterAll, beforeAll, describe, expect, it, vitest } from 'vitest';

vitest.mock(import('@inversifyjs/reflect-metadata-utils'));

import {
  buildArrayMetadataWithElement,
  buildEmptyArrayMetadata,
  getOwnReflectMetadata,
  setReflectMetadata,
  updateOwnReflectMetadata,
} from '@inversifyjs/reflect-metadata-utils';

import { commandMetadataReflectKey } from '../../reflectMetadata/data/commandMetadataReflectKey.js';
import { commandRouteMetadataReflectKey } from '../../reflectMetadata/data/commandRouteMetadataReflectKey.js';
import { type CommandMetadata } from '../models/CommandMetadata.js';
import { type MessageRouteMetadata } from '../models/MessageRouteMetadata.js';
import { type TransportDeclaration } from '../models/TransportDeclaration.js';
import { Command, type CommandOptions } from './Command.js';

describe(Command, () => {
  describe('having an identifier', () => {
    let optionsFixture: CommandOptions;
    let targetFixture: NewableFunction;

    beforeAll(() => {
      optionsFixture = {
        identifier: 'stock.reserve',
      };
      targetFixture = class ReserveStock {};
    });

    describe('when called, and the command is not defined', () => {
      beforeAll(() => {
        vitest.mocked(getOwnReflectMetadata).mockReturnValueOnce(undefined);

        Command(optionsFixture)(targetFixture);
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should call getOwnReflectMetadata()', () => {
        expect(getOwnReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          commandMetadataReflectKey,
        );
      });

      it('should call setReflectMetadata()', () => {
        const expectedMetadata: CommandMetadata = {
          identifier: optionsFixture.identifier,
        };

        expect(setReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          commandMetadataReflectKey,
          expectedMetadata,
        );
      });

      it('should not call updateOwnReflectMetadata()', () => {
        expect(updateOwnReflectMetadata).not.toHaveBeenCalled();
      });
    });

    describe('when called, and the command is already defined', () => {
      let errorFixture: unknown;

      beforeAll(() => {
        vitest.mocked(getOwnReflectMetadata).mockReturnValueOnce({
          identifier: 'stock.existing',
        });

        try {
          Command(optionsFixture)(targetFixture);
        } catch (error: unknown) {
          errorFixture = error;
        }
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should call getOwnReflectMetadata()', () => {
        expect(getOwnReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          commandMetadataReflectKey,
        );
      });

      it('should throw an Error', () => {
        expect(errorFixture).toBeInstanceOf(Error);
        expect((errorFixture as Error).message).toBe(
          `Command already defined on target "${targetFixture.name}".`,
        );
      });

      it('should not call setReflectMetadata()', () => {
        expect(setReflectMetadata).not.toHaveBeenCalled();
      });
    });
  });

  describe('having no identifier', () => {
    describe('when called, and the command is not defined', () => {
      let optionsFixture: CommandOptions;
      let targetFixture: NewableFunction;

      beforeAll(() => {
        optionsFixture = {};
        targetFixture = class ReleaseStock {};

        vitest.mocked(getOwnReflectMetadata).mockReturnValueOnce(undefined);

        Command(optionsFixture)(targetFixture);
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should call setReflectMetadata() with an undefined identifier', () => {
        const expectedMetadata: CommandMetadata = {
          identifier: undefined,
        };

        expect(setReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          commandMetadataReflectKey,
          expectedMetadata,
        );
      });
    });
  });

  describe('having transports', () => {
    let optionsFixture: CommandOptions;
    let targetFixture: NewableFunction;
    let transportFixture: TransportDeclaration;

    beforeAll(() => {
      transportFixture = {
        identifier: Symbol('amqp'),
      };
      optionsFixture = {
        identifier: 'stock.reserve',
        transports: [transportFixture],
      };
      targetFixture = class ReserveStock {};
    });

    describe('when called, and the command is not defined', () => {
      let callbackFixture: (arrayMetadata: unknown[]) => unknown[];

      beforeAll(() => {
        callbackFixture = (arrayMetadata: unknown[]): unknown[] =>
          arrayMetadata;

        vitest.mocked(getOwnReflectMetadata).mockReturnValueOnce(undefined);
        vitest
          .mocked(buildArrayMetadataWithElement)
          .mockReturnValueOnce(callbackFixture);

        Command(optionsFixture)(targetFixture);
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should call setReflectMetadata()', () => {
        const expectedMetadata: CommandMetadata = {
          identifier: optionsFixture.identifier,
        };

        expect(setReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          commandMetadataReflectKey,
          expectedMetadata,
        );
      });

      it('should call buildArrayMetadataWithElement()', () => {
        const expectedMetadata: MessageRouteMetadata = {
          message: targetFixture,
          transports: [transportFixture],
        };

        expect(buildArrayMetadataWithElement).toHaveBeenCalledExactlyOnceWith(
          expectedMetadata,
        );
      });

      it('should call updateOwnReflectMetadata()', () => {
        expect(updateOwnReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          Reflect,
          commandRouteMetadataReflectKey,
          buildEmptyArrayMetadata,
          callbackFixture,
        );
      });
    });
  });

  describe('having empty transports', () => {
    describe('when called, and the command is not defined', () => {
      let optionsFixture: CommandOptions;
      let targetFixture: NewableFunction;

      beforeAll(() => {
        optionsFixture = {
          transports: [],
        };
        targetFixture = class ReserveStock {};

        vitest.mocked(getOwnReflectMetadata).mockReturnValueOnce(undefined);

        Command(optionsFixture)(targetFixture);
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should call setReflectMetadata()', () => {
        const expectedMetadata: CommandMetadata = {
          identifier: undefined,
        };

        expect(setReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          commandMetadataReflectKey,
          expectedMetadata,
        );
      });

      it('should not call updateOwnReflectMetadata()', () => {
        expect(updateOwnReflectMetadata).not.toHaveBeenCalled();
      });
    });
  });
});
