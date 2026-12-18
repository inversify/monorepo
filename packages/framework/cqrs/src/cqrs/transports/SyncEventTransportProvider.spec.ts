import { beforeAll, describe, expect, it } from 'vitest';

import 'reflect-metadata/lite';

import { Container, type ServiceIdentifier } from 'inversify';

import { type CqrsEventHandler } from '../models/CqrsEventHandler.js';
import { type HandlerConfig } from '../models/HandlerConfig.js';
import { SyncEventTransportProvider } from './SyncEventTransportProvider.js';
import { syncTransportIdentifier } from './SyncTransportProvider.js';

class StockReserved {
  public readonly sku: string;

  constructor(sku: string) {
    this.sku = sku;
  }
}

function buildHandlerConfig(input: {
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  handler: Function;
  serviceIdentifier: ServiceIdentifier | undefined;
}): HandlerConfig {
  return {
    handler: input.handler,
    message: {
      identifier: undefined,
      type: StockReserved,
    },
    serviceIdentifier: input.serviceIdentifier,
    transport: {
      identifier: syncTransportIdentifier,
    },
  };
}

async function waitForHandlers(): Promise<void> {
  await new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

describe(SyncEventTransportProvider, () => {
  describe('.send', () => {
    describe('having two handlers, the first one failing and the second one never settling', () => {
      let errorFixture: Error;
      let eventFixture: StockReserved;
      let reportedErrors: [object, unknown][];
      let secondStarted: boolean;

      beforeAll(async () => {
        errorFixture = new Error('handler failed');
        eventFixture = new StockReserved('sku-1');
        reportedErrors = [];
        secondStarted = false;

        class FailingHandler implements CqrsEventHandler<StockReserved> {
          public handle(): void {
            throw errorFixture;
          }
        }

        class PendingHandler implements CqrsEventHandler<StockReserved> {
          public async handle(): Promise<void> {
            secondStarted = true;

            await new Promise<void>((): void => undefined);
          }
        }

        const container: Container = new Container();

        container.bind(FailingHandler).toConstantValue(new FailingHandler());
        container.bind(PendingHandler).toConstantValue(new PendingHandler());

        const transportProvider: SyncEventTransportProvider =
          new SyncEventTransportProvider(
            (event: object, error: unknown): void => {
              reportedErrors.push([event, error]);
            },
          );

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: FailingHandler,
            serviceIdentifier: undefined,
          }),
          buildHandlerConfig({
            handler: PendingHandler,
            serviceIdentifier: undefined,
          }),
        ]);

        void transportProvider.send(eventFixture, StockReserved);

        await waitForHandlers();
      });

      it('should start every handler', () => {
        expect(secondStarted).toBe(true);
      });

      it('should report the failure before every handler settled', () => {
        expect(reportedErrors).toStrictEqual([[eventFixture, errorFixture]]);
      });
    });

    describe('having two failing handlers', () => {
      let firstErrorFixture: Error;
      let eventFixture: StockReserved;
      let reportedErrors: [object, unknown][];
      let result: unknown;
      let secondErrorFixture: Error;

      beforeAll(async () => {
        firstErrorFixture = new Error('first handler failed');
        eventFixture = new StockReserved('sku-1');
        reportedErrors = [];
        secondErrorFixture = new Error('second handler failed');

        class FirstHandler implements CqrsEventHandler<StockReserved> {
          public handle(): void {
            throw firstErrorFixture;
          }
        }

        class SecondHandler implements CqrsEventHandler<StockReserved> {
          public async handle(): Promise<void> {
            throw secondErrorFixture;
          }
        }

        const container: Container = new Container();

        container.bind(FirstHandler).toConstantValue(new FirstHandler());
        container.bind(SecondHandler).toConstantValue(new SecondHandler());

        const transportProvider: SyncEventTransportProvider =
          new SyncEventTransportProvider(
            (event: object, error: unknown): void => {
              reportedErrors.push([event, error]);
            },
          );

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: FirstHandler,
            serviceIdentifier: undefined,
          }),
          buildHandlerConfig({
            handler: SecondHandler,
            serviceIdentifier: undefined,
          }),
        ]);

        result = await transportProvider.send(eventFixture, StockReserved);
      });

      it('should report each failure on its own', () => {
        expect(reportedErrors).toStrictEqual([
          [eventFixture, firstErrorFixture],
          [eventFixture, secondErrorFixture],
        ]);
      });

      it('should resolve', () => {
        expect(result).toBeUndefined();
      });
    });

    describe('when called with a type that has no handler', () => {
      let errorFixture: unknown;

      beforeAll(async () => {
        const transportProvider: SyncEventTransportProvider =
          new SyncEventTransportProvider((): void => undefined);

        await transportProvider.initialize(new Container(), []);

        try {
          await transportProvider.send(
            new StockReserved('sku-1'),
            StockReserved,
          );
        } catch (error: unknown) {
          errorFixture = error;
        }
      });

      it('should throw an Error', () => {
        expect(errorFixture).toBeInstanceOf(Error);
        expect((errorFixture as Error).message).toBe(
          'No handler found for message StockReserved',
        );
      });
    });
  });
});
