import { beforeAll, describe, expect, it } from 'vitest';

import 'reflect-metadata/lite';

import { Container, type ServiceIdentifier } from 'inversify';

import { Command } from '../decorators/Command.js';
import { type CqrsCommandHandler } from '../models/CqrsCommandHandler.js';
import { type HandlerConfig } from '../models/HandlerConfig.js';
import { SyncCommandTransportProvider } from './SyncCommandTransportProvider.js';
import { syncTransportIdentifier } from './SyncTransportProvider.js';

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

describe(SyncCommandTransportProvider, () => {
  describe('.send', () => {
    describe('having a handler bound to its class', () => {
      let commandFixture: ReserveStock;
      let handlerFixture: ReserveStockHandler;

      beforeAll(async () => {
        commandFixture = new ReserveStock('sku-1');
        handlerFixture = new ReserveStockHandler();

        const container: Container = new Container();

        container.bind(ReserveStockHandler).toConstantValue(handlerFixture);

        const transportProvider: SyncCommandTransportProvider =
          new SyncCommandTransportProvider();

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: ReserveStockHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
        ]);
        await transportProvider.send(commandFixture, ReserveStock);
      });

      it('should await the handler with the command', () => {
        expect(handlerFixture.executedCommand).toBe(commandFixture);
      });
    });

    describe('having a handler bound to a service identifier', () => {
      let commandFixture: ReserveStock;
      let handlerFixture: ReserveStockHandler;

      beforeAll(async () => {
        const serviceIdentifierFixture: ServiceIdentifier = Symbol(
          'reserve-stock-handler',
        );

        commandFixture = new ReserveStock('sku-1');
        handlerFixture = new ReserveStockHandler();

        const container: Container = new Container();

        container
          .bind(serviceIdentifierFixture)
          .toConstantValue(handlerFixture);

        const transportProvider: SyncCommandTransportProvider =
          new SyncCommandTransportProvider();

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: UnusedHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: serviceIdentifierFixture,
          }),
        ]);
        await transportProvider.send(commandFixture, ReserveStock);
      });

      it('should await the handler bound to the service identifier', () => {
        expect(handlerFixture.executedCommand).toBe(commandFixture);
      });
    });

    describe('having handlers registered for a command identifier', () => {
      describe('when called with the registered type, and the message is another class', () => {
        let commandFixture: object;
        let eventsFixture: string[];
        let executedCommandFixture: object | undefined;
        let transportProvider: SyncCommandTransportProvider;

        beforeAll(async () => {
          eventsFixture = [];
          executedCommandFixture = undefined;

          @Command({
            identifier: 'stock.reserve',
          })
          class PhantomReserveStock {
            public readonly sku: string;

            constructor(sku: string) {
              this.sku = sku;
            }
          }

          class FirstHandler implements CqrsCommandHandler {
            public handle(command: object): void {
              executedCommandFixture = command;
              eventsFixture.push('first');
            }
          }

          class SecondHandler implements CqrsCommandHandler {
            public handle(): void {
              eventsFixture.push('second');
            }
          }

          commandFixture = new PhantomReserveStock('sku-phantom');

          const container: Container = new Container();

          container.bind(FirstHandler).toConstantValue(new FirstHandler());
          container.bind(SecondHandler).toConstantValue(new SecondHandler());

          transportProvider = new SyncCommandTransportProvider();

          await transportProvider.initialize(container, [
            buildHandlerConfig({
              handler: FirstHandler,
              messageIdentifier: 'stock.reserve',
              messageType: ReserveStock,
              serviceIdentifier: undefined,
            }),
            buildHandlerConfig({
              handler: SecondHandler,
              messageIdentifier: 'stock.reserve',
              messageType: ReserveStock,
              serviceIdentifier: undefined,
            }),
          ]);
          await transportProvider.send(commandFixture, ReserveStock);
          await transportProvider.send(commandFixture, ReserveStock);
        });

        it('should await each registered handler with the command', () => {
          expect(eventsFixture).toStrictEqual([
            'first',
            'second',
            'first',
            'second',
          ]);
          expect(executedCommandFixture).toBe(commandFixture);
        });

        it('should keep the registered type list', () => {
          expect(Array.from(transportProvider.getConfigList())).toStrictEqual([
            {
              params: ReserveStock,
              type: ReserveStock,
            },
          ]);
        });
      });
    });

    describe('having a handler that returns a promise', () => {
      let eventsFixture: string[];

      beforeAll(async () => {
        eventsFixture = [];

        let markHandlerWaiting: () => void = (): void => undefined;
        let releaseHandler: () => void = (): void => undefined;
        const handlerWaiting: Promise<void> = new Promise<void>(
          (resolve: () => void): void => {
            markHandlerWaiting = resolve;
          },
        );

        class AsyncReserveStockHandler implements CqrsCommandHandler<ReserveStock> {
          public async handle(): Promise<void> {
            eventsFixture.push('handler-start');
            markHandlerWaiting();

            await new Promise<void>((resolve: () => void): void => {
              releaseHandler = (): void => {
                eventsFixture.push('handler-end');
                resolve();
              };
            });
          }
        }

        const container: Container = new Container();

        container
          .bind(AsyncReserveStockHandler)
          .toConstantValue(new AsyncReserveStockHandler());

        const transportProvider: SyncCommandTransportProvider =
          new SyncCommandTransportProvider();

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: AsyncReserveStockHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
        ]);

        const sent: Promise<void> = transportProvider.send(
          new ReserveStock('sku-1'),
          ReserveStock,
        );

        await handlerWaiting;
        eventsFixture.push('before-release');
        releaseHandler();
        await sent;
        eventsFixture.push('after-send');
      });

      it('should resolve after the handler', () => {
        expect(eventsFixture).toStrictEqual([
          'handler-start',
          'before-release',
          'handler-end',
          'after-send',
        ]);
      });
    });

    describe('having two handlers for the command', () => {
      let eventsFixture: string[];

      beforeAll(async () => {
        eventsFixture = [];

        let markFirstWaiting: () => void = (): void => undefined;
        let releaseFirst: () => void = (): void => undefined;
        const firstWaiting: Promise<void> = new Promise<void>(
          (resolve: () => void): void => {
            markFirstWaiting = resolve;
          },
        );

        class FirstHandler implements CqrsCommandHandler<ReserveStock> {
          public async handle(): Promise<void> {
            eventsFixture.push('first-start');
            markFirstWaiting();

            await new Promise<void>((resolve: () => void): void => {
              releaseFirst = (): void => {
                eventsFixture.push('first-end');
                resolve();
              };
            });
          }
        }

        class SecondHandler implements CqrsCommandHandler<ReserveStock> {
          public handle(): void {
            eventsFixture.push('second');
          }
        }

        const container: Container = new Container();

        container.bind(FirstHandler).toConstantValue(new FirstHandler());
        container.bind(SecondHandler).toConstantValue(new SecondHandler());

        const transportProvider: SyncCommandTransportProvider =
          new SyncCommandTransportProvider();

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: FirstHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
          buildHandlerConfig({
            handler: SecondHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
        ]);

        const sent: Promise<void> = transportProvider.send(
          new ReserveStock('sku-1'),
          ReserveStock,
        );

        await firstWaiting;
        await new Promise<void>((resolve: () => void): void => {
          setImmediate(resolve);
        });
        eventsFixture.push('before-release');
        releaseFirst();
        await sent;
        eventsFixture.push('after-send');
      });

      it('should run every handler without waiting for the previous one', () => {
        expect(eventsFixture).toStrictEqual([
          'first-start',
          'second',
          'before-release',
          'first-end',
          'after-send',
        ]);
      });
    });

    describe('when called, and the transport is not initialized', () => {
      let errorFixture: unknown;

      beforeAll(async () => {
        try {
          await new SyncCommandTransportProvider().send(
            new ReserveStock('sku-1'),
            ReserveStock,
          );
        } catch (error: unknown) {
          errorFixture = error;
        }
      });

      it('should throw an Error', () => {
        expect(errorFixture).toBeInstanceOf(Error);
        expect((errorFixture as Error).message).toBe(
          'Sync transport is not initialized',
        );
      });
    });

    describe('when called, and no handler is registered for the command', () => {
      let errorFixture: unknown;

      beforeAll(async () => {
        const transportProvider: SyncCommandTransportProvider =
          new SyncCommandTransportProvider();

        await transportProvider.initialize(new Container(), [
          buildHandlerConfig({
            handler: ReserveStockHandler,
            messageIdentifier: 'stock.release',
            messageType: ReleaseStock,
            serviceIdentifier: undefined,
          }),
        ]);

        try {
          await transportProvider.send(new ReserveStock('sku-1'), ReserveStock);
        } catch (error: unknown) {
          errorFixture = error;
        }
      });

      it('should throw an Error', () => {
        expect(errorFixture).toBeInstanceOf(Error);
        expect((errorFixture as Error).message).toBe(
          'No handler found for message ReserveStock',
        );
      });
    });

    describe('when called with a type that has no handler, and the message carries a registered identifier', () => {
      let errorFixture: unknown;
      let handlerFixture: ReserveStockHandler;
      let transportProvider: SyncCommandTransportProvider;

      beforeAll(async () => {
        @Command({
          identifier: 'stock.reserve',
        })
        class UnmappedReserveStock {}

        handlerFixture = new ReserveStockHandler();

        const container: Container = new Container();

        container.bind(ReserveStockHandler).toConstantValue(handlerFixture);

        transportProvider = new SyncCommandTransportProvider();

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: ReserveStockHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReleaseStock,
            serviceIdentifier: undefined,
          }),
        ]);

        try {
          await transportProvider.send(
            new UnmappedReserveStock(),
            UnmappedReserveStock,
          );
        } catch (error: unknown) {
          errorFixture = error;
        }
      });

      it('should throw an Error', () => {
        expect(errorFixture).toBeInstanceOf(Error);
        expect((errorFixture as Error).message).toBe(
          'No handler found for message UnmappedReserveStock',
        );
      });

      it('should not run the handler of the identifier', () => {
        expect(handlerFixture.executedCommand).toBeUndefined();
      });

      it('should keep the registered command list', () => {
        expect(Array.from(transportProvider.getConfigList())).toStrictEqual([
          {
            params: ReleaseStock,
            type: ReleaseStock,
          },
        ]);
      });
    });

    describe('when called, and handler.handle() throws', () => {
      let errorFixture: unknown;
      let secondExecuted: boolean;

      beforeAll(async () => {
        secondExecuted = false;

        class ThrowingHandler implements CqrsCommandHandler<ReserveStock> {
          public handle(): void {
            throw new Error('handler failed');
          }
        }

        class SecondHandler implements CqrsCommandHandler<ReserveStock> {
          public handle(): void {
            secondExecuted = true;
          }
        }

        const container: Container = new Container();

        container.bind(ThrowingHandler).toConstantValue(new ThrowingHandler());
        container.bind(SecondHandler).toConstantValue(new SecondHandler());

        const transportProvider: SyncCommandTransportProvider =
          new SyncCommandTransportProvider();

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: ThrowingHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
          buildHandlerConfig({
            handler: SecondHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
        ]);

        try {
          await transportProvider.send(new ReserveStock('sku-1'), ReserveStock);
        } catch (error: unknown) {
          errorFixture = error;
        }
      });

      it('should throw the handler error', () => {
        expect(errorFixture).toBeInstanceOf(Error);
        expect((errorFixture as Error).message).toBe('handler failed');
      });

      it('should execute the next handler', () => {
        expect(secondExecuted).toBe(true);
      });
    });

    describe('when called, and handler.handle() rejects', () => {
      let errorFixture: unknown;
      let secondExecuted: boolean;

      beforeAll(async () => {
        secondExecuted = false;

        class RejectingHandler implements CqrsCommandHandler<ReserveStock> {
          public async handle(): Promise<void> {
            await Promise.reject(new Error('handler failed'));
          }
        }

        class SecondHandler implements CqrsCommandHandler<ReserveStock> {
          public handle(): void {
            secondExecuted = true;
          }
        }

        const container: Container = new Container();

        container
          .bind(RejectingHandler)
          .toConstantValue(new RejectingHandler());
        container.bind(SecondHandler).toConstantValue(new SecondHandler());

        const transportProvider: SyncCommandTransportProvider =
          new SyncCommandTransportProvider();

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: RejectingHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
          buildHandlerConfig({
            handler: SecondHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
        ]);

        try {
          await transportProvider.send(new ReserveStock('sku-1'), ReserveStock);
        } catch (error: unknown) {
          errorFixture = error;
        }
      });

      it('should throw the handler error', () => {
        expect(errorFixture).toBeInstanceOf(Error);
        expect((errorFixture as Error).message).toBe('handler failed');
      });

      it('should execute the next handler', () => {
        expect(secondExecuted).toBe(true);
      });
    });

    describe('when called, and two handlers fail', () => {
      let errorFixture: unknown;
      let firstErrorFixture: Error;
      let secondErrorFixture: Error;

      beforeAll(async () => {
        firstErrorFixture = new Error('first failed');
        secondErrorFixture = new Error('second failed');

        class FirstHandler implements CqrsCommandHandler<ReserveStock> {
          public handle(): void {
            throw firstErrorFixture;
          }
        }

        class SecondHandler implements CqrsCommandHandler<ReserveStock> {
          public async handle(): Promise<void> {
            await Promise.reject(secondErrorFixture);
          }
        }

        const container: Container = new Container();

        container.bind(FirstHandler).toConstantValue(new FirstHandler());
        container.bind(SecondHandler).toConstantValue(new SecondHandler());

        const transportProvider: SyncCommandTransportProvider =
          new SyncCommandTransportProvider();

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: FirstHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
          buildHandlerConfig({
            handler: SecondHandler,
            messageIdentifier: 'stock.reserve',
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
        ]);

        try {
          await transportProvider.send(new ReserveStock('sku-1'), ReserveStock);
        } catch (error: unknown) {
          errorFixture = error;
        }
      });

      it('should throw an AggregateError with both handler errors', () => {
        expect(errorFixture).toBeInstanceOf(AggregateError);
        expect((errorFixture as AggregateError).message).toBe(
          '2 handlers failed for message ReserveStock',
        );
        expect((errorFixture as AggregateError).errors).toStrictEqual([
          firstErrorFixture,
          secondErrorFixture,
        ]);
      });
    });

    describe('when called, and the resolved handler does not implement handle', () => {
      let errorFixture: unknown;

      beforeAll(async () => {
        class NotAHandler {}

        const container: Container = new Container();

        container.bind(NotAHandler).toConstantValue(new NotAHandler());

        const transportProvider: SyncCommandTransportProvider =
          new SyncCommandTransportProvider();

        await transportProvider.initialize(container, [
          buildHandlerConfig({
            handler: NotAHandler,
            messageIdentifier: undefined,
            messageType: ReserveStock,
            serviceIdentifier: undefined,
          }),
        ]);

        try {
          await transportProvider.send(new ReserveStock('sku-1'), ReserveStock);
        } catch (error: unknown) {
          errorFixture = error;
        }
      });

      it('should throw an Error', () => {
        expect(errorFixture).toBeInstanceOf(Error);
        expect((errorFixture as Error).message).toBe(
          'Handler for message ReserveStock does not implement handle',
        );
      });
    });
  });
});
