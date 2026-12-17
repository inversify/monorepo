import { beforeAll, describe, expect, it } from 'vitest';

import 'reflect-metadata/lite';

import { type ServiceIdentifier } from 'inversify';

import { Command } from '../decorators/Command.js';
import { Event } from '../decorators/Event.js';
import { MessageHandlerRouter } from './MessageHandlerRouter.js';

class ReserveStock {}

class ReleaseStock {}

class StockReserved {}

describe(MessageHandlerRouter, () => {
  describe('.getRegisteredTypes', () => {
    describe('having handlers for two commands', () => {
      describe('when called', () => {
        // oxlint-disable-next-line typescript/no-unsafe-function-type
        let result: Function[];

        beforeAll(() => {
          const router: MessageHandlerRouter = new MessageHandlerRouter();

          router.register({
            identifier: 'stock.reserve',
            serviceIdentifier: Symbol('reserve'),
            type: ReserveStock,
          });
          router.register({
            identifier: 'stock.reserve',
            serviceIdentifier: Symbol('reserve-audit'),
            type: ReserveStock,
          });
          router.register({
            identifier: 'stock.release',
            serviceIdentifier: Symbol('release'),
            type: ReleaseStock,
          });

          result = Array.from(router.getRegisteredTypes());
        });

        it('should return each command type once', () => {
          expect(result).toStrictEqual([ReserveStock, ReleaseStock]);
        });
      });
    });
  });

  describe('.route', () => {
    describe('having two handlers registered for a command', () => {
      describe('when called', () => {
        let firstServiceIdentifierFixture: ServiceIdentifier;
        let result: ServiceIdentifier[] | undefined;
        let secondServiceIdentifierFixture: ServiceIdentifier;

        beforeAll(() => {
          firstServiceIdentifierFixture = Symbol('reserve');
          secondServiceIdentifierFixture = Symbol('reserve-audit');

          const router: MessageHandlerRouter = new MessageHandlerRouter();

          router.register({
            identifier: 'stock.reserve',
            serviceIdentifier: firstServiceIdentifierFixture,
            type: ReserveStock,
          });
          router.register({
            identifier: 'stock.reserve',
            serviceIdentifier: secondServiceIdentifierFixture,
            type: ReserveStock,
          });

          result = router.route(new ReserveStock());
        });

        it('should return the service identifiers in registration order', () => {
          expect(result).toStrictEqual([
            firstServiceIdentifierFixture,
            secondServiceIdentifierFixture,
          ]);
        });
      });
    });

    describe('having handlers registered for two command types with the same identifier', () => {
      describe('when called', () => {
        let firstServiceIdentifierFixture: ServiceIdentifier;
        let releaseResult: ServiceIdentifier[] | undefined;
        let reserveResult: ServiceIdentifier[] | undefined;
        let secondServiceIdentifierFixture: ServiceIdentifier;

        beforeAll(() => {
          firstServiceIdentifierFixture = Symbol('reserve');
          secondServiceIdentifierFixture = Symbol('release');

          const router: MessageHandlerRouter = new MessageHandlerRouter();

          router.register({
            identifier: 'stock.change',
            serviceIdentifier: firstServiceIdentifierFixture,
            type: ReserveStock,
          });
          router.register({
            identifier: 'stock.change',
            serviceIdentifier: secondServiceIdentifierFixture,
            type: ReleaseStock,
          });

          reserveResult = router.route(new ReserveStock());
          releaseResult = router.route(new ReleaseStock());
        });

        it('should return the same handler list for both command types', () => {
          expect(releaseResult).toBe(reserveResult);
          expect(reserveResult).toStrictEqual([
            firstServiceIdentifierFixture,
            secondServiceIdentifierFixture,
          ]);
        });
      });
    });

    describe('having a handler registered for a command identifier', () => {
      describe('when called, and the command type is not registered and has that identifier', () => {
        let commandFixture: object;
        let firstServiceIdentifierFixture: ServiceIdentifier;
        let phantomResult: ServiceIdentifier[] | undefined;
        let registeredResult: ServiceIdentifier[] | undefined;
        // oxlint-disable-next-line typescript/no-unsafe-function-type
        let registeredTypes: Function[];
        let secondServiceIdentifierFixture: ServiceIdentifier;

        beforeAll(() => {
          firstServiceIdentifierFixture = Symbol('reserve');
          secondServiceIdentifierFixture = Symbol('reserve-audit');

          @Command({
            identifier: 'stock.reserve',
          })
          class PhantomReserveStock {}

          const router: MessageHandlerRouter = new MessageHandlerRouter();

          router.register({
            identifier: 'stock.reserve',
            serviceIdentifier: firstServiceIdentifierFixture,
            type: ReserveStock,
          });

          commandFixture = new PhantomReserveStock();
          phantomResult = router.route(commandFixture);

          router.register({
            identifier: 'stock.reserve',
            serviceIdentifier: secondServiceIdentifierFixture,
            type: ReserveStock,
          });

          registeredResult = router.route(new ReserveStock());
          registeredTypes = Array.from(router.getRegisteredTypes());
        });

        it('should return the same handler list for the command', () => {
          expect(registeredResult).toBe(phantomResult);
          expect(registeredResult).toStrictEqual([
            firstServiceIdentifierFixture,
            secondServiceIdentifierFixture,
          ]);
        });

        it('should register the command type', () => {
          expect(registeredTypes).toStrictEqual([
            ReserveStock,
            commandFixture.constructor,
          ]);
        });
      });
    });

    describe('having a handler registered for an event identifier', () => {
      describe('when called, and the event type is not registered and has that identifier', () => {
        let phantomResult: ServiceIdentifier[] | undefined;
        let registeredResult: ServiceIdentifier[] | undefined;
        let serviceIdentifierFixture: ServiceIdentifier;

        beforeAll(() => {
          serviceIdentifierFixture = Symbol('reserved');

          @Event({
            identifier: 'stock.reserved',
          })
          class PhantomStockReserved {}

          const router: MessageHandlerRouter = new MessageHandlerRouter();

          router.register({
            identifier: 'stock.reserved',
            serviceIdentifier: serviceIdentifierFixture,
            type: StockReserved,
          });

          phantomResult = router.route(new PhantomStockReserved());
          registeredResult = router.route(new StockReserved());
        });

        it('should return the handler list of the event', () => {
          expect(phantomResult).toBe(registeredResult);
          expect(phantomResult).toStrictEqual([serviceIdentifierFixture]);
        });
      });
    });

    describe('having a handler registered for a message with command and event metadata', () => {
      describe('when called, and the message has command and event identifiers', () => {
        let result: ServiceIdentifier[] | undefined;
        let serviceIdentifierFixture: ServiceIdentifier;

        beforeAll(() => {
          serviceIdentifierFixture = Symbol('reserve');

          @Command({
            identifier: 'stock.reserve',
          })
          @Event({
            identifier: 'stock.reserved',
          })
          class AmbiguousStock {}

          const router: MessageHandlerRouter = new MessageHandlerRouter();

          router.register({
            identifier: 'stock.reserve',
            serviceIdentifier: serviceIdentifierFixture,
            type: ReserveStock,
          });

          result = router.route(new AmbiguousStock());
        });

        it('should route by the command identifier', () => {
          expect(result).toStrictEqual([serviceIdentifierFixture]);
        });
      });

      describe('when called, and the message has an empty command identifier and an event identifier', () => {
        let result: ServiceIdentifier[] | undefined;
        let serviceIdentifierFixture: ServiceIdentifier;

        beforeAll(() => {
          serviceIdentifierFixture = Symbol('reserved');

          @Command({})
          @Event({
            identifier: 'stock.reserved',
          })
          class EventLikeStock {}

          const router: MessageHandlerRouter = new MessageHandlerRouter();

          router.register({
            identifier: 'stock.reserved',
            serviceIdentifier: serviceIdentifierFixture,
            type: StockReserved,
          });

          result = router.route(new EventLikeStock());
        });

        it('should route by the event identifier', () => {
          expect(result).toStrictEqual([serviceIdentifierFixture]);
        });
      });
    });

    describe('when called, and no handler is registered for the command', () => {
      let result: ServiceIdentifier[] | undefined;

      beforeAll(() => {
        result = new MessageHandlerRouter().route(new ReserveStock());
      });

      it('should return undefined', () => {
        expect(result).toBeUndefined();
      });
    });

    describe('when called, and the command identifier is not mapped', () => {
      let result: ServiceIdentifier[] | undefined;

      beforeAll(() => {
        @Command({
          identifier: 'stock.unknown',
        })
        class UnknownStock {}

        const router: MessageHandlerRouter = new MessageHandlerRouter();

        router.register({
          identifier: 'stock.release',
          serviceIdentifier: Symbol('release'),
          type: ReleaseStock,
        });

        result = router.route(new UnknownStock());
      });

      it('should return undefined', () => {
        expect(result).toBeUndefined();
      });
    });
  });
});
