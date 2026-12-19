import { afterAll, beforeAll, describe, expect, it, vitest } from 'vitest';

vitest.mock(import('@inversifyjs/reflect-metadata-utils'));

import {
  buildArrayMetadataWithElement,
  buildEmptyArrayMetadata,
  getOwnReflectMetadata,
  setReflectMetadata,
  updateOwnReflectMetadata,
} from '@inversifyjs/reflect-metadata-utils';

import { eventMetadataReflectKey } from '../../reflectMetadata/data/eventMetadataReflectKey.js';
import { eventRouteMetadataReflectKey } from '../../reflectMetadata/data/eventRouteMetadataReflectKey.js';
import { type EventMetadata } from '../models/EventMetadata.js';
import { type MessageRouteMetadata } from '../models/MessageRouteMetadata.js';
import { type TransportDeclaration } from '../models/TransportDeclaration.js';
import { Event, type EventOptions } from './Event.js';

describe(Event, () => {
  describe('having an identifier', () => {
    let optionsFixture: EventOptions;
    let targetFixture: NewableFunction;

    beforeAll(() => {
      optionsFixture = {
        identifier: 'stock.reserved',
      };
      targetFixture = class StockReserved {};
    });

    describe('when called, and the event is not defined', () => {
      beforeAll(() => {
        vitest.mocked(getOwnReflectMetadata).mockReturnValueOnce(undefined);

        Event(optionsFixture)(targetFixture);
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should call getOwnReflectMetadata()', () => {
        expect(getOwnReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          eventMetadataReflectKey,
        );
      });

      it('should call setReflectMetadata()', () => {
        const expectedMetadata: EventMetadata = {
          identifier: optionsFixture.identifier,
        };

        expect(setReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          eventMetadataReflectKey,
          expectedMetadata,
        );
      });

      it('should not call updateOwnReflectMetadata()', () => {
        expect(updateOwnReflectMetadata).not.toHaveBeenCalled();
      });
    });

    describe('when called, and the event is already defined', () => {
      let errorFixture: unknown;

      beforeAll(() => {
        vitest.mocked(getOwnReflectMetadata).mockReturnValueOnce({
          identifier: 'stock.existing',
        });

        try {
          Event(optionsFixture)(targetFixture);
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
          eventMetadataReflectKey,
        );
      });

      it('should throw an Error', () => {
        expect(errorFixture).toBeInstanceOf(Error);
        expect((errorFixture as Error).message).toBe(
          `Event already defined on target "${targetFixture.name}".`,
        );
      });

      it('should not call setReflectMetadata()', () => {
        expect(setReflectMetadata).not.toHaveBeenCalled();
      });
    });
  });

  describe('having no identifier', () => {
    describe('when called, and the event is not defined', () => {
      let optionsFixture: EventOptions;
      let targetFixture: NewableFunction;

      beforeAll(() => {
        optionsFixture = {};
        targetFixture = class StockReleased {};

        vitest.mocked(getOwnReflectMetadata).mockReturnValueOnce(undefined);

        Event(optionsFixture)(targetFixture);
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should call setReflectMetadata() with an undefined identifier', () => {
        const expectedMetadata: EventMetadata = {
          identifier: undefined,
        };

        expect(setReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          eventMetadataReflectKey,
          expectedMetadata,
        );
      });
    });
  });

  describe('having transports', () => {
    let optionsFixture: EventOptions;
    let targetFixture: NewableFunction;
    let transportFixture: TransportDeclaration;

    beforeAll(() => {
      transportFixture = {
        identifier: Symbol('amqp'),
      };
      optionsFixture = {
        identifier: 'stock.reserved',
        transports: [transportFixture],
      };
      targetFixture = class StockReserved {};
    });

    describe('when called, and the event is not defined', () => {
      let callbackFixture: (arrayMetadata: unknown[]) => unknown[];

      beforeAll(() => {
        callbackFixture = (arrayMetadata: unknown[]): unknown[] =>
          arrayMetadata;

        vitest.mocked(getOwnReflectMetadata).mockReturnValueOnce(undefined);
        vitest
          .mocked(buildArrayMetadataWithElement)
          .mockReturnValueOnce(callbackFixture);

        Event(optionsFixture)(targetFixture);
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should call setReflectMetadata()', () => {
        const expectedMetadata: EventMetadata = {
          identifier: optionsFixture.identifier,
        };

        expect(setReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          eventMetadataReflectKey,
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
          eventRouteMetadataReflectKey,
          buildEmptyArrayMetadata,
          callbackFixture,
        );
      });
    });
  });

  describe('having empty transports', () => {
    describe('when called, and the event is not defined', () => {
      let optionsFixture: EventOptions;
      let targetFixture: NewableFunction;

      beforeAll(() => {
        optionsFixture = {
          transports: [],
        };
        targetFixture = class StockReserved {};

        vitest.mocked(getOwnReflectMetadata).mockReturnValueOnce(undefined);

        Event(optionsFixture)(targetFixture);
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should call setReflectMetadata()', () => {
        const expectedMetadata: EventMetadata = {
          identifier: undefined,
        };

        expect(setReflectMetadata).toHaveBeenCalledExactlyOnceWith(
          targetFixture,
          eventMetadataReflectKey,
          expectedMetadata,
        );
      });

      it('should not call updateOwnReflectMetadata()', () => {
        expect(updateOwnReflectMetadata).not.toHaveBeenCalled();
      });
    });
  });
});
