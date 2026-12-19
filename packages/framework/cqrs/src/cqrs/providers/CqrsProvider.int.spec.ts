import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  type MockInstance,
  vitest,
} from 'vitest';

import 'reflect-metadata/lite';

import { ConsoleLogger } from '@inversifyjs/logger';
import { Container } from 'inversify';

import { commandHandlerMetadataReflectKey } from '../../reflectMetadata/data/commandHandlerMetadataReflectKey.js';
import { commandMetadataReflectKey } from '../../reflectMetadata/data/commandMetadataReflectKey.js';
import { commandRouteMetadataReflectKey } from '../../reflectMetadata/data/commandRouteMetadataReflectKey.js';
import { eventHandlerMetadataReflectKey } from '../../reflectMetadata/data/eventHandlerMetadataReflectKey.js';
import { eventMetadataReflectKey } from '../../reflectMetadata/data/eventMetadataReflectKey.js';
import { eventRouteMetadataReflectKey } from '../../reflectMetadata/data/eventRouteMetadataReflectKey.js';
import { queryHandlerMetadataReflectKey } from '../../reflectMetadata/data/queryHandlerMetadataReflectKey.js';
import { queryMetadataReflectKey } from '../../reflectMetadata/data/queryMetadataReflectKey.js';
import { Command } from '../decorators/Command.js';
import { CommandHandler } from '../decorators/CommandHandler.js';
import { Event } from '../decorators/Event.js';
import { EventHandler } from '../decorators/EventHandler.js';
import { Query } from '../decorators/Query.js';
import { QueryHandler } from '../decorators/QueryHandler.js';
import { type CqrsCommandHandler } from '../models/CqrsCommandHandler.js';
import { type CqrsEventHandler } from '../models/CqrsEventHandler.js';
import { type CqrsQueryHandler } from '../models/CqrsQueryHandler.js';
import { type HandlerConfig } from '../models/HandlerConfig.js';
import { type MessageRouteConfig } from '../models/MessageRouteConfig.js';
import { type TransportDeclaration } from '../models/TransportDeclaration.js';
import { type TransportProvider } from '../models/TransportProvider.js';
import { type TransportProviderConfig } from '../models/TransportProviderConfig.js';
import { SyncTransportDeclaration } from '../transports/SyncTransportDeclaration.js';
import { CqrsProvider } from './CqrsProvider.js';

const events: string[] = [];
const published: string[] = [];

const stockReserved: {
  gate: Promise<void>;
  release: () => void;
} = {
  gate: Promise.resolve(),
  release: () => {},
};

async function waitForEventHandlers(): Promise<void> {
  await new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

@Command({
  identifier: 'stock.reserve',
})
class ReserveStock {
  public readonly sku: string;

  constructor(sku: string) {
    this.sku = sku;
  }
}

@Command({
  identifier: 'stock.reserve',
})
class DuplicateReserveStock {
  public readonly sku: string;

  constructor(sku: string) {
    this.sku = sku;
  }
}

@Query({
  identifier: 'stock.get',
})
class GetStock {
  public readonly sku: string;

  constructor(sku: string) {
    this.sku = sku;
  }
}

@Query({
  identifier: 'stock.get',
})
class DuplicateGetStock {
  public readonly sku: string;

  constructor(sku: string) {
    this.sku = sku;
  }
}

@QueryHandler({
  query: GetStock,
})
class GetStockHandler implements CqrsQueryHandler<GetStock, string> {
  public async handle(query: GetStock): Promise<string> {
    await Promise.resolve();

    return `stock:${query.sku}`;
  }
}

@Event({
  identifier: 'stock.reserved',
})
class StockReserved {
  public readonly sku: string;

  constructor(sku: string) {
    this.sku = sku;
  }
}

@Event({
  identifier: 'stock.reserved',
})
class DuplicateStockReserved {
  public readonly sku: string;

  constructor(sku: string) {
    this.sku = sku;
  }
}

@Event({
  identifier: 'stock.depleted',
})
class StockDepleted {
  public readonly sku: string;

  constructor(sku: string) {
    this.sku = sku;
  }
}

class StockUnknown {}

const recordingTransportIdentifier: symbol = Symbol('recording');

class RecordingTransportDeclaration implements TransportDeclaration {
  public readonly identifier: symbol;

  constructor(public readonly destination: string) {
    this.identifier = recordingTransportIdentifier;
  }
}

/**
 * Sends to named destinations, and records the handler routes it would
 * receive from. Its params are the destination names, so routes reaching the
 * same destination share their params.
 */
class RecordingTransportProvider implements TransportProvider<string> {
  public readonly handlerConfigs: HandlerConfig[];
  public readonly messageRouteConfigs: MessageRouteConfig[];
  public readonly sent: [string, object][];
  readonly #configs: TransportProviderConfig<string>[];

  constructor() {
    this.handlerConfigs = [];
    this.messageRouteConfigs = [];
    this.sent = [];
    this.#configs = [];
  }

  public getConfigList(): Iterable<TransportProviderConfig<string>> {
    return this.#configs;
  }

  public getIdentifier(): symbol {
    return recordingTransportIdentifier;
  }

  public async initialize(
    _container: Container,
    configList: Iterable<HandlerConfig>,
    messageRouteConfigList: Iterable<MessageRouteConfig>,
  ): Promise<void> {
    this.handlerConfigs.push(...configList);
    this.messageRouteConfigs.push(...messageRouteConfigList);

    for (const config of this.messageRouteConfigs) {
      const destination: string = (
        config.transport as RecordingTransportDeclaration
      ).destination;

      if (
        !this.#configs.some(
          (existing: TransportProviderConfig<string>): boolean =>
            existing.type === config.message.type &&
            existing.params === destination,
        )
      ) {
        this.#configs.push({
          params: destination,
          type: config.message.type,
        });
      }
    }
  }

  public async send(message: object, params: string): Promise<void> {
    this.sent.push([params, message]);
  }
}

@Event({
  identifier: 'users.created',
  transports: [new RecordingTransportDeclaration('users')],
})
class UsersCreated {
  constructor(public readonly id: string) {}
}

@Command({
  identifier: 'invoice.issue',
  transports: [new RecordingTransportDeclaration('invoices')],
})
class IssueInvoice {
  constructor(public readonly id: string) {}
}

const ordersDeclaration: RecordingTransportDeclaration =
  new RecordingTransportDeclaration('orders');

@Event({
  identifier: 'order.placed',
  transports: [ordersDeclaration],
})
class OrderPlaced {
  constructor(public readonly id: string) {}
}

@EventHandler({
  event: OrderPlaced,
  transports: [ordersDeclaration],
})
class OrderPlacedHandler implements CqrsEventHandler<OrderPlaced> {
  public handle(): void {}
}

@Event({
  identifier: 'user.deleted',
  transports: [new RecordingTransportDeclaration('users.fanout')],
})
class UserDeleted {
  constructor(public readonly id: string) {}
}

@EventHandler({
  event: UserDeleted,
  transports: [new RecordingTransportDeclaration('users.deleted.queue')],
})
class UserDeletedHandler implements CqrsEventHandler<UserDeleted> {
  public handle(): void {}
}

@Command({
  identifier: 'stock.reserve',
})
@Event({
  identifier: 'stock.reserved',
})
class StockReservedAlias {
  public readonly sku: string;

  constructor(sku: string) {
    this.sku = sku;
  }
}

@EventHandler({
  event: StockDepleted,
})
class FailStockDepletedHandler implements CqrsEventHandler<StockDepleted> {
  public handle(): void {
    throw new Error('audit log failed');
  }
}

@EventHandler({
  event: StockDepleted,
})
class RecordStockDepletedHandler implements CqrsEventHandler<StockDepleted> {
  public handle(event: StockDepleted): void {
    published.push(`record:${event.sku}`);
  }
}

@EventHandler({
  event: StockReserved,
})
class NotifyStockReservedHandler implements CqrsEventHandler<StockReserved> {
  public async handle(event: StockReserved): Promise<void> {
    published.push(`start:${event.sku}`);

    await stockReserved.gate;

    published.push(`end:${event.sku}`);
  }
}

@EventHandler({
  event: StockReserved,
})
class AuditStockReservedHandler implements CqrsEventHandler<StockReserved> {
  public handle(event: StockReserved): void {
    published.push(`audit:${event.sku}`);
  }
}

@CommandHandler({
  command: ReserveStock,
  transports: [new SyncTransportDeclaration()],
})
class ReserveStockHandler implements CqrsCommandHandler<ReserveStock> {
  public async handle(command: ReserveStock): Promise<void> {
    events.push(`start:${command.sku}`);

    await Promise.resolve();

    events.push(`end:${command.sku}`);
  }
}

describe(CqrsProvider, () => {
  afterAll(() => {
    Reflect.deleteMetadata(commandHandlerMetadataReflectKey, Reflect);
    Reflect.deleteMetadata(commandMetadataReflectKey, ReserveStock);
    Reflect.deleteMetadata(commandMetadataReflectKey, DuplicateReserveStock);
    Reflect.deleteMetadata(queryHandlerMetadataReflectKey, Reflect);
    Reflect.deleteMetadata(queryMetadataReflectKey, GetStock);
    Reflect.deleteMetadata(queryMetadataReflectKey, DuplicateGetStock);
    Reflect.deleteMetadata(eventHandlerMetadataReflectKey, Reflect);
    Reflect.deleteMetadata(eventMetadataReflectKey, StockReserved);
    Reflect.deleteMetadata(eventMetadataReflectKey, DuplicateStockReserved);
    Reflect.deleteMetadata(eventMetadataReflectKey, StockDepleted);
    Reflect.deleteMetadata(commandMetadataReflectKey, StockReservedAlias);
    Reflect.deleteMetadata(eventMetadataReflectKey, StockReservedAlias);
    Reflect.deleteMetadata(commandRouteMetadataReflectKey, Reflect);
    Reflect.deleteMetadata(eventRouteMetadataReflectKey, Reflect);
    Reflect.deleteMetadata(eventMetadataReflectKey, UsersCreated);
    Reflect.deleteMetadata(commandMetadataReflectKey, IssueInvoice);
    Reflect.deleteMetadata(eventMetadataReflectKey, OrderPlaced);
    Reflect.deleteMetadata(eventMetadataReflectKey, UserDeleted);
  });

  describe('having transports declared on messages', () => {
    let provider: CqrsProvider;
    let transportProvider: RecordingTransportProvider;

    beforeAll(async () => {
      transportProvider = new RecordingTransportProvider();
      provider = new CqrsProvider([transportProvider]);

      await provider.provide(new Container());
    });

    describe('.provide', () => {
      it('should pass the handler routes to receive from', () => {
        expect(transportProvider.handlerConfigs).toStrictEqual([
          {
            handler: OrderPlacedHandler,
            message: {
              identifier: 'order.placed',
              type: OrderPlaced,
            },
            serviceIdentifier: undefined,
            transport: ordersDeclaration,
          },
          {
            handler: UserDeletedHandler,
            message: {
              identifier: 'user.deleted',
              type: UserDeleted,
            },
            serviceIdentifier: undefined,
            transport: new RecordingTransportDeclaration('users.deleted.queue'),
          },
        ]);
      });

      it('should pass the message routes to send through', () => {
        expect(transportProvider.messageRouteConfigs).toStrictEqual([
          {
            message: {
              identifier: 'invoice.issue',
              type: IssueInvoice,
            },
            transport: new RecordingTransportDeclaration('invoices'),
          },
          {
            message: {
              identifier: 'users.created',
              type: UsersCreated,
            },
            transport: new RecordingTransportDeclaration('users'),
          },
          {
            message: {
              identifier: 'order.placed',
              type: OrderPlaced,
            },
            transport: ordersDeclaration,
          },
          {
            message: {
              identifier: 'user.deleted',
              type: UserDeleted,
            },
            transport: new RecordingTransportDeclaration('users.fanout'),
          },
        ]);
      });
    });

    describe('.getCommandBus().send', () => {
      describe('when called, and the command declares a transport and has no handler', () => {
        let command: IssueInvoice;

        beforeAll(async () => {
          transportProvider.sent.length = 0;
          command = new IssueInvoice('invoice-1');

          await provider.getCommandBus().send(command);
        });

        it('should send the command through the transport', () => {
          expect(transportProvider.sent).toStrictEqual([['invoices', command]]);
        });
      });
    });

    describe('.getEventBus().send', () => {
      describe('when called, and the event declares a transport and has no handler', () => {
        let event: UsersCreated;

        beforeAll(async () => {
          transportProvider.sent.length = 0;
          event = new UsersCreated('user-1');

          provider.getEventBus().send(event);

          await waitForEventHandlers();
        });

        it('should send the event through the transport', () => {
          expect(transportProvider.sent).toStrictEqual([['users', event]]);
        });
      });

      describe('when called, and the event and its handler declare the same destination', () => {
        let event: OrderPlaced;

        beforeAll(async () => {
          transportProvider.sent.length = 0;
          event = new OrderPlaced('order-1');

          provider.getEventBus().send(event);

          await waitForEventHandlers();
        });

        it('should send the event to the destination once', () => {
          expect(transportProvider.sent).toStrictEqual([['orders', event]]);
        });
      });

      describe('when called, and the event and its handler declare different destinations', () => {
        let event: UserDeleted;

        beforeAll(async () => {
          transportProvider.sent.length = 0;
          event = new UserDeleted('user-2');

          provider.getEventBus().send(event);

          await waitForEventHandlers();
        });

        it('should send the event to the event destination only', () => {
          expect(transportProvider.sent).toStrictEqual([
            ['users.fanout', event],
          ]);
        });
      });
    });
  });

  describe('.getCommandBus', () => {
    describe('.send', () => {
      describe('having a handler bound for the sync transport', () => {
        let provider: CqrsProvider;

        beforeAll(async () => {
          events.length = 0;

          const container: Container = new Container();

          container.bind(ReserveStockHandler).toSelf();

          provider = new CqrsProvider();

          await provider.provide(container);
        });

        describe('when called', () => {
          beforeAll(async () => {
            events.length = 0;

            await provider.getCommandBus().send(new ReserveStock('sku-1'));
          });

          it('should await the handler', () => {
            expect(events).toStrictEqual(['start:sku-1', 'end:sku-1']);
          });
        });

        describe('when called, and the command class is different and has the same identifier', () => {
          beforeAll(async () => {
            events.length = 0;

            await provider
              .getCommandBus()
              .send(new DuplicateReserveStock('sku-2'));
          });

          it('should await the handler', () => {
            expect(events).toStrictEqual(['start:sku-2', 'end:sku-2']);
          });
        });
      });
    });
  });

  describe('.getQueryBus', () => {
    describe('.send', () => {
      describe('having a handler for the query', () => {
        let provider: CqrsProvider;

        beforeAll(async () => {
          const container: Container = new Container();

          container.bind(GetStockHandler).toSelf();

          provider = new CqrsProvider();

          await provider.provide(container);
        });

        describe('when called', () => {
          let result: unknown;

          beforeAll(async () => {
            result = await provider.getQueryBus().send(new GetStock('sku-1'));
          });

          it('should return the handler result', () => {
            expect(result).toBe('stock:sku-1');
          });
        });

        describe('when called, and the query class is different and has the same identifier', () => {
          let result: unknown;

          beforeAll(async () => {
            result = await provider
              .getQueryBus()
              .send(new DuplicateGetStock('sku-2'));
          });

          it('should return the handler result', () => {
            expect(result).toBe('stock:sku-2');
          });
        });
      });
    });
  });

  describe('.getEventBus', () => {
    describe('.send', () => {
      describe('having handlers for the event', () => {
        let provider: CqrsProvider;

        beforeAll(async () => {
          const container: Container = new Container();

          container.bind(NotifyStockReservedHandler).toSelf();
          container.bind(AuditStockReservedHandler).toSelf();
          container.bind(FailStockDepletedHandler).toSelf();
          container.bind(RecordStockDepletedHandler).toSelf();

          provider = new CqrsProvider();

          await provider.provide(container);
        });

        describe('when called', () => {
          beforeAll(async () => {
            published.length = 0;
            stockReserved.gate = new Promise<void>((resolve: () => void) => {
              stockReserved.release = resolve;
            });

            provider.getEventBus().send(new StockReserved('sku-1'));

            await waitForEventHandlers();
          });

          afterAll(async () => {
            stockReserved.release();
            stockReserved.gate = Promise.resolve();

            await waitForEventHandlers();
          });

          it('should return before the handler settles', () => {
            expect(published).toStrictEqual(['start:sku-1', 'audit:sku-1']);
          });

          describe('when the handler settles', () => {
            beforeAll(async () => {
              stockReserved.release();

              await waitForEventHandlers();
            });

            it('should finish the handler', () => {
              expect(published).toStrictEqual([
                'start:sku-1',
                'audit:sku-1',
                'end:sku-1',
              ]);
            });
          });
        });

        describe('when called, and the event class is different and has the same identifier', () => {
          beforeAll(async () => {
            published.length = 0;
            stockReserved.gate = Promise.resolve();

            provider.getEventBus().send(new DuplicateStockReserved('sku-2'));

            await waitForEventHandlers();
          });

          it('should run the handlers', () => {
            expect(published).toStrictEqual([
              'start:sku-2',
              'audit:sku-2',
              'end:sku-2',
            ]);
          });
        });

        describe('when called, and the event class also carries a command identifier', () => {
          let commandEvents: string[];

          beforeAll(async () => {
            published.length = 0;
            commandEvents = [...events];
            stockReserved.gate = Promise.resolve();

            provider.getEventBus().send(new StockReservedAlias('sku-4'));

            await waitForEventHandlers();
          });

          it('should run the event handlers', () => {
            expect(published).toStrictEqual([
              'start:sku-4',
              'audit:sku-4',
              'end:sku-4',
            ]);
          });

          it('should not run the command handler', () => {
            expect(events).toStrictEqual(commandEvents);
          });
        });

        describe('when called, and no handler is registered for the event', () => {
          let consoleLoggerErrorSpy: MockInstance;
          let errorFixture: unknown;

          beforeAll(() => {
            consoleLoggerErrorSpy = vitest
              .spyOn(ConsoleLogger.prototype, 'error')
              .mockImplementation(() => undefined);

            try {
              provider.getEventBus().send(new StockUnknown());
            } catch (error: unknown) {
              errorFixture = error;
            }
          });

          afterAll(() => {
            consoleLoggerErrorSpy.mockRestore();
          });

          it('should not throw', () => {
            expect(errorFixture).toBeUndefined();
          });

          it('should log the missing route', () => {
            expect(consoleLoggerErrorSpy).toHaveBeenCalledExactlyOnceWith(
              'No transport provider found for event StockUnknown',
            );
          });
        });

        describe('when called, and a handler throws', () => {
          beforeAll(async () => {
            published.length = 0;

            provider.getEventBus().send(new StockDepleted('sku-3'));

            await waitForEventHandlers();
          });

          it('should run the other handler', () => {
            expect(published).toStrictEqual(['record:sku-3']);
          });
        });
      });
    });
  });
});
