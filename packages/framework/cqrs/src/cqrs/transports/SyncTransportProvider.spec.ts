import { beforeAll, describe, expect, it } from 'vitest';

import 'reflect-metadata/lite';

import { Container, type ServiceIdentifier } from 'inversify';

import { type CqrsCommandHandler } from '../models/CqrsCommandHandler.js';
import { type HandlerConfig } from '../models/HandlerConfig.js';
import {
  SyncTransportProvider,
  type SyncTransportParams,
  syncTransportIdentifier,
} from './SyncTransportProvider.js';

class SyncTransportProviderFixture extends SyncTransportProvider {
  public async send(message: object, type: SyncTransportParams): Promise<void> {
    await Promise.all(this._startHandlers(message, type));
  }
}

class ReserveStock {
  public readonly sku: string;

  constructor(sku: string) {
    this.sku = sku;
  }
}

class ReleaseStock {}

class ReserveStockHandler implements CqrsCommandHandler<ReserveStock> {
  public executedCommand: ReserveStock | undefined = undefined;

  public handle(command: ReserveStock): void {
    this.executedCommand = command;
  }
}

class UnusedHandler implements CqrsCommandHandler<ReserveStock> {
  public handle(): void {
    throw new Error('Resolved the handler class');
  }
}

function buildHandlerConfig(input: {
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  handler: Function;
  messageIdentifier: string | symbol | undefined;
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  messageType: Function;
  serviceIdentifier: ServiceIdentifier | undefined;
}): HandlerConfig {
  return {
    handler: input.handler,
    message: {
      identifier: input.messageIdentifier,
      type: input.messageType,
    },
    serviceIdentifier: input.serviceIdentifier,
    transport: {
      identifier: syncTransportIdentifier,
    },
  };
}

describe(SyncTransportProvider, () => {
  describe('.getIdentifier', () => {
    describe('when called', () => {
      let result: string | symbol;

      beforeAll(() => {
        result = new SyncTransportProviderFixture().getIdentifier();
      });

      it('should return the sync transport identifier', () => {
        expect(result).toBe(syncTransportIdentifier);
      });
    });
  });

  describe('.getConfigList', () => {
    describe('having no initialized handlers', () => {
      describe('when called', () => {
        let result: Iterable<HandlerConfig['message']['type']>;

        beforeAll(() => {
          result = Array.from(
            new SyncTransportProviderFixture().getConfigList(),
          ).map(
            (config: { type: HandlerConfig['message']['type'] }) => config.type,
          );
        });

        it('should return an empty list', () => {
          expect(result).toStrictEqual([]);
        });
      });
    });

    describe('having initialized handlers for two commands', () => {
      describe('when called', () => {
        let transportProvider: SyncTransportProvider;

        beforeAll(async () => {
          transportProvider = new SyncTransportProviderFixture();

          await transportProvider.initialize(new Container(), [
            buildHandlerConfig({
              handler: ReserveStockHandler,
              messageIdentifier: 'stock.reserve',
              messageType: ReserveStock,
              serviceIdentifier: undefined,
            }),
            buildHandlerConfig({
              handler: ReserveStockHandler,
              messageIdentifier: 'stock.release',
              messageType: ReleaseStock,
              serviceIdentifier: undefined,
            }),
          ]);
        });

        it('should return one config for each command', () => {
          expect(Array.from(transportProvider.getConfigList())).toStrictEqual([
            {
              params: ReserveStock,
              type: ReserveStock,
            },
            {
              params: ReleaseStock,
              type: ReleaseStock,
            },
          ]);
        });
      });
    });

    describe('having two handlers for the same command', () => {
      describe('when called', () => {
        let transportProvider: SyncTransportProvider;

        beforeAll(async () => {
          transportProvider = new SyncTransportProviderFixture();

          await transportProvider.initialize(new Container(), [
            buildHandlerConfig({
              handler: ReserveStockHandler,
              messageIdentifier: 'stock.reserve',
              messageType: ReserveStock,
              serviceIdentifier: undefined,
            }),
            buildHandlerConfig({
              handler: UnusedHandler,
              messageIdentifier: 'stock.reserve',
              messageType: ReserveStock,
              serviceIdentifier: Symbol('reserve-stock-audit'),
            }),
          ]);
        });

        it('should return one config for the command', () => {
          expect(Array.from(transportProvider.getConfigList())).toStrictEqual([
            {
              params: ReserveStock,
              type: ReserveStock,
            },
          ]);
        });
      });
    });
  });

  describe('.getConfigList (shared identifier)', () => {
    describe('having handlers for two types sharing an identifier', () => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(async () => {
          const transportProvider: SyncTransportProviderFixture =
            new SyncTransportProviderFixture();

          await transportProvider.initialize(new Container(), [
            buildHandlerConfig({
              handler: ReserveStockHandler,
              messageIdentifier: 'stock',
              messageType: ReserveStock,
              serviceIdentifier: undefined,
            }),
            buildHandlerConfig({
              handler: UnusedHandler,
              messageIdentifier: 'stock',
              messageType: ReleaseStock,
              serviceIdentifier: undefined,
            }),
          ]);

          result = Array.from(transportProvider.getConfigList());
        });

        it('should return the first type of the group as the params of both', () => {
          expect(result).toStrictEqual([
            {
              params: ReserveStock,
              type: ReserveStock,
            },
            {
              params: ReserveStock,
              type: ReleaseStock,
            },
          ]);
        });
      });
    });
  });

  describe('.initialize', () => {
    describe('when called, and initialize() was already called', () => {
      let errorFixture: unknown;
      let transportProvider: SyncTransportProvider;

      beforeAll(async () => {
        transportProvider = new SyncTransportProviderFixture();

        await transportProvider.initialize(new Container(), [
          buildHandlerConfig({
            handler: ReserveStockHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
        ]);

        try {
          await transportProvider.initialize(new Container(), [
            buildHandlerConfig({
              handler: ReserveStockHandler,
              messageIdentifier: 'stock.release',
              messageType: ReleaseStock,
              serviceIdentifier: undefined,
            }),
          ]);
        } catch (error: unknown) {
          errorFixture = error;
        }
      });

      it('should throw an Error', () => {
        expect(errorFixture).toBeInstanceOf(Error);
        expect((errorFixture as Error).message).toBe(
          'Sync transport is already initialized',
        );
      });

      it('should keep the handlers from the first initialize()', () => {
        expect(Array.from(transportProvider.getConfigList())).toStrictEqual([
          {
            params: ReserveStock,
            type: ReserveStock,
          },
        ]);
      });
    });

    describe('having handler configs', () => {
      describe('when called', () => {
        let executed: boolean;

        beforeAll(async () => {
          executed = false;

          class RecordingHandler implements CqrsCommandHandler<ReserveStock> {
            public handle(): void {
              executed = true;
            }
          }

          const container: Container = new Container();

          container
            .bind(RecordingHandler)
            .toConstantValue(new RecordingHandler());

          await new SyncTransportProviderFixture().initialize(container, [
            buildHandlerConfig({
              handler: RecordingHandler,
              messageIdentifier: undefined,
              messageType: ReserveStock,
              serviceIdentifier: undefined,
            }),
          ]);
        });

        it('should not execute the handler', () => {
          expect(executed).toBe(false);
        });
      });
    });
  });
});
