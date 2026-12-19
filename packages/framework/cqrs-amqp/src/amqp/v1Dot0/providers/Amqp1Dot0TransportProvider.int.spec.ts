import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  type Mock,
  type Mocked,
  vitest,
} from 'vitest';

import 'reflect-metadata/lite';

import {
  Command,
  type CommandBus,
  CommandHandler,
  CqrsProvider,
  Event,
  type EventBus,
  EventHandler,
  type CqrsEventHandler,
} from '@inversifyjs/framework-cqrs';
import { type Logger } from '@inversifyjs/logger';
import {
  Container,
  inject,
  type Newable,
  type ServiceIdentifier,
} from 'inversify';

import {
  AmqpTestPeer,
  type AmqpTestPeerDisposition,
  type AmqpTestPeerReceiverDisposition,
} from '../../../test/peers/AmqpTestPeer.js';
import { Amqp1Dot0TransportDeclaration } from '../declarations/Amqp1Dot0TransportDeclaration.js';
import { Amqp1Dot0SendError } from '../errors/Amqp1Dot0SendError.js';
import { type Amqp1Dot0ConnectionConfig } from '../models/Amqp1Dot0ConnectionConfig.js';
import { type Amqp1Dot0Message } from '../models/Amqp1Dot0Message.js';
import { type Amqp1Dot0MessageHandler } from '../models/Amqp1Dot0MessageHandler.js';
import { type Amqp1Dot0ReconnectOptions } from '../models/Amqp1Dot0ReconnectOptions.js';
import { type Amqp1Dot0SendFailure } from '../models/Amqp1Dot0SendFailure.js';
import { type Amqp1Dot0Serializer } from '../models/Amqp1Dot0Serializer.js';
import { type Amqp1Dot0TransportProviderOptions } from '../models/Amqp1Dot0TransportProviderOptions.js';
import { Amqp1Dot0TransportProvider } from './Amqp1Dot0TransportProvider.js';

const PEER: string = 'peer';
const REFUSING_PEER: string = 'refusing-peer';

function buildSendError(
  message: string,
  options: {
    address: string;
    attempts?: number;
    inDoubt?: boolean;
    reason: Amqp1Dot0SendError['reason'];
  },
): Amqp1Dot0SendError {
  const attempts: number = options.attempts ?? 1;

  return new Amqp1Dot0SendError(message, {
    attempts,
    cause: attempts === 0 ? undefined : new Error(message),
    inDoubt: options.inDoubt ?? false,
    params: { address: options.address, connectionIdentifier: PEER },
    reason: options.reason,
  });
}

interface ThrottlingRecord {
  active: number;
  maxActive: number;
}

interface OrderRecords {
  readonly archivedOrderIds: string[];
  readonly auditedOrderIds: string[];
  readonly cancelledOrderIds: string[];
  readonly createdOrders: CreateOrder[];
  readonly earlyOrderIds: string[];
  readonly loggedOrderIds: string[];
  readonly paidOrderIds: string[];
  readonly refundedOrderIds: string[];
  readonly shippedOrderIds: string[];
  readonly throttling: ThrottlingRecord;
}

interface Closable {
  close(): Promise<void>;
}

interface Cleanup {
  close(): Promise<void>;
  track<T extends Closable>(value: T): T;
}

interface ConnectionsOptions {
  readonly listenersEnabled?: boolean;
  readonly reconnect?: boolean | Amqp1Dot0ReconnectOptions;
  readonly sessionBufferSize?: number;
}

interface ConsumerSetup {
  readonly records: OrderRecords;
  readonly transport: Amqp1Dot0TransportProvider;
}

interface ProducerSetup {
  readonly commandBus: CommandBus;
  readonly eventBus: EventBus;
  readonly transport: Amqp1Dot0TransportProvider;
}

const orderRecordsServiceIdentifier: ServiceIdentifier<OrderRecords> =
  Symbol('OrderRecords');

const eventBusServiceIdentifier: ServiceIdentifier<EventBus> =
  Symbol('EventBus');

function buildOrderRecords(): OrderRecords {
  return {
    archivedOrderIds: [],
    auditedOrderIds: [],
    cancelledOrderIds: [],
    createdOrders: [],
    earlyOrderIds: [],
    loggedOrderIds: [],
    paidOrderIds: [],
    refundedOrderIds: [],
    shippedOrderIds: [],
    throttling: { active: 0, maxActive: 0 },
  };
}

function readBody(message: Amqp1Dot0Message): string {
  const section: Uint8Array | undefined =
    message.body.kind === 'data' ? message.body.sections[0] : undefined;

  if (section === undefined) {
    throw new Error('Expected a data section body');
  }

  return Buffer.from(section).toString('utf8');
}

function parseOrderId(message: Amqp1Dot0Message): string {
  const payload: unknown = JSON.parse(readBody(message));

  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('orderId' in payload) ||
    typeof payload.orderId !== 'string'
  ) {
    throw new Error('Expected an order payload');
  }

  return payload.orderId;
}

class CreateOrder {
  constructor(public readonly orderId: string) {}
}

class CancelOrder {
  constructor(public readonly orderId: string) {}
}

class RefundOrder {
  constructor(public readonly orderId: string) {}
}

class EarlyOrder {
  constructor(public readonly orderId: string) {}
}

class FailingOrder {
  constructor(public readonly orderId: string) {}
}

class UnclaimedOrder {
  constructor(public readonly orderId: string) {}
}

class PeerRejectedOrder {
  constructor(public readonly orderId: string) {}
}

class RefusedOrder {}

class ThrottledOrder {
  constructor(public readonly orderId: string) {}
}

class UnsettledOrder {
  constructor(public readonly orderId: string) {}
}

@Event({})
class OrderLogged {
  constructor(public readonly orderId: string) {}
}

@EventHandler({ event: OrderLogged })
class OrderLoggedHandler implements CqrsEventHandler<OrderLogged> {
  constructor(
    @inject(orderRecordsServiceIdentifier)
    private readonly records: OrderRecords,
  ) {}

  public handle(event: OrderLogged): void {
    this.records.loggedOrderIds.push(event.orderId);
  }
}

@Event({})
class OrderShipped {
  constructor(public readonly orderId: string) {}
}

@EventHandler({
  event: OrderShipped,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.shipped',
      connectionIdentifier: PEER,
    }),
  ],
})
class OrderShippedHandler implements Amqp1Dot0MessageHandler<OrderShipped> {
  constructor(
    @inject(orderRecordsServiceIdentifier)
    private readonly records: OrderRecords,
  ) {}

  public deserialize(message: Amqp1Dot0Message): OrderShipped {
    return new OrderShipped(parseOrderId(message));
  }

  public handle(event: OrderShipped): void {
    this.records.shippedOrderIds.push(event.orderId);
  }
}

@Event({
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.placed',
      connectionIdentifier: PEER,
    }),
  ],
})
class OrderPlaced {
  constructor(public readonly orderId: string) {}
}

@Command({
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'invoices.issue',
      connectionIdentifier: PEER,
    }),
  ],
})
class IssueInvoice {
  constructor(public readonly orderId: string) {}
}

@Event({
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.archived.fanout',
      connectionIdentifier: PEER,
    }),
  ],
})
class OrderArchived {
  constructor(public readonly orderId: string) {}
}

// The test peer has no fanout: this event stands in for the broker binding
// that copies orders.archived.fanout messages to orders.archived.queue.
@Event({
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.archived.queue',
      connectionIdentifier: PEER,
    }),
  ],
})
class OrderArchivedCopy {
  constructor(public readonly orderId: string) {}
}

@EventHandler({
  event: OrderArchived,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.archived.queue',
      connectionIdentifier: PEER,
    }),
  ],
})
class OrderArchivedHandler implements Amqp1Dot0MessageHandler<OrderArchived> {
  constructor(
    @inject(orderRecordsServiceIdentifier)
    private readonly records: OrderRecords,
  ) {}

  public deserialize(message: Amqp1Dot0Message): OrderArchived {
    return new OrderArchived(parseOrderId(message));
  }

  public handle(event: OrderArchived): void {
    this.records.archivedOrderIds.push(event.orderId);
  }
}

@Event({
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.paid',
      connectionIdentifier: PEER,
    }),
  ],
})
class OrderPaid {
  constructor(public readonly orderId: string) {}
}

@EventHandler({
  event: OrderPaid,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.paid',
      connectionIdentifier: PEER,
    }),
  ],
})
class OrderPaidHandler implements Amqp1Dot0MessageHandler<OrderPaid> {
  constructor(
    @inject(orderRecordsServiceIdentifier)
    private readonly records: OrderRecords,
  ) {}

  public deserialize(message: Amqp1Dot0Message): OrderPaid {
    return new OrderPaid(parseOrderId(message));
  }

  public handle(event: OrderPaid): void {
    this.records.paidOrderIds.push(event.orderId);
  }
}

@CommandHandler({
  command: CreateOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.create',
      connectionIdentifier: PEER,
    }),
  ],
})
class CreateOrderHandler implements Amqp1Dot0MessageHandler<CreateOrder> {
  constructor(
    @inject(orderRecordsServiceIdentifier)
    private readonly records: OrderRecords,
  ) {}

  public deserialize(message: Amqp1Dot0Message): CreateOrder {
    return new CreateOrder(parseOrderId(message));
  }

  public handle(command: CreateOrder): void {
    this.records.createdOrders.push(command);
  }
}

@CommandHandler({
  command: CreateOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.create',
      connectionIdentifier: PEER,
    }),
  ],
})
class AuditCreateOrderHandler implements Amqp1Dot0MessageHandler<CreateOrder> {
  constructor(
    @inject(orderRecordsServiceIdentifier)
    private readonly records: OrderRecords,
  ) {}

  public async deserialize(message: Amqp1Dot0Message): Promise<CreateOrder> {
    return new CreateOrder(parseOrderId(message));
  }

  public async handle(command: CreateOrder): Promise<void> {
    this.records.auditedOrderIds.push(command.orderId);
  }
}

@CommandHandler({
  command: CancelOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.mixed',
      connectionIdentifier: PEER,
    }),
  ],
})
class CancelOrderHandler implements Amqp1Dot0MessageHandler<CancelOrder> {
  constructor(
    @inject(orderRecordsServiceIdentifier)
    private readonly records: OrderRecords,
  ) {}

  public deserialize(message: Amqp1Dot0Message): CancelOrder | undefined {
    if (message.properties?.subject !== CancelOrder.name) {
      return undefined;
    }

    return new CancelOrder(parseOrderId(message));
  }

  public handle(command: CancelOrder): void {
    this.records.cancelledOrderIds.push(command.orderId);
  }
}

@CommandHandler({
  command: RefundOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.mixed',
      connectionIdentifier: PEER,
    }),
  ],
})
class RefundOrderHandler implements Amqp1Dot0MessageHandler<RefundOrder> {
  constructor(
    @inject(orderRecordsServiceIdentifier)
    private readonly records: OrderRecords,
  ) {}

  public deserialize(message: Amqp1Dot0Message): RefundOrder | undefined {
    if (message.properties?.subject !== RefundOrder.name) {
      return undefined;
    }

    return new RefundOrder(parseOrderId(message));
  }

  public handle(command: RefundOrder): void {
    this.records.refundedOrderIds.push(command.orderId);
  }
}

@CommandHandler({
  command: EarlyOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.early',
      connectionIdentifier: PEER,
    }),
  ],
})
class EarlyOrderHandler implements Amqp1Dot0MessageHandler<EarlyOrder> {
  constructor(
    @inject(orderRecordsServiceIdentifier)
    private readonly records: OrderRecords,
    @inject(eventBusServiceIdentifier)
    private readonly eventBus: EventBus,
  ) {}

  public deserialize(message: Amqp1Dot0Message): EarlyOrder {
    return new EarlyOrder(parseOrderId(message));
  }

  public handle(command: EarlyOrder): void {
    this.records.earlyOrderIds.push(command.orderId);

    this.eventBus.send(new OrderLogged(command.orderId));
  }
}

@CommandHandler({
  command: FailingOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.failing',
      connectionIdentifier: PEER,
    }),
  ],
})
class FailingOrderHandler implements Amqp1Dot0MessageHandler<FailingOrder> {
  public deserialize(message: Amqp1Dot0Message): FailingOrder {
    return new FailingOrder(parseOrderId(message));
  }

  public handle(): void {
    throw new Error('Inventory is unavailable');
  }
}

@CommandHandler({
  command: UnclaimedOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.unclaimed',
      connectionIdentifier: PEER,
    }),
  ],
})
class UnclaimedOrderHandler implements Amqp1Dot0MessageHandler<UnclaimedOrder> {
  public deserialize(): undefined {
    return undefined;
  }

  public handle(): void {
    throw new Error('Unexpected handle() call');
  }
}

@CommandHandler({
  command: PeerRejectedOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.peer-rejected',
      connectionIdentifier: PEER,
    }),
  ],
})
class PeerRejectedOrderHandler implements Amqp1Dot0MessageHandler<PeerRejectedOrder> {
  public deserialize(): undefined {
    return undefined;
  }

  public handle(): void {
    throw new Error('Unexpected handle() call');
  }
}

@CommandHandler({
  command: RefusedOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.refused',
      connectionIdentifier: REFUSING_PEER,
    }),
  ],
})
class RefusedOrderHandler implements Amqp1Dot0MessageHandler<RefusedOrder> {
  public deserialize(): undefined {
    return undefined;
  }

  public handle(): void {
    throw new Error('Unexpected handle() call');
  }
}

@CommandHandler({
  command: ThrottledOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.throttled',
      connectionIdentifier: PEER,
    }),
  ],
})
class ThrottledOrderHandler implements Amqp1Dot0MessageHandler<ThrottledOrder> {
  constructor(
    @inject(orderRecordsServiceIdentifier)
    private readonly records: OrderRecords,
  ) {}

  public deserialize(message: Amqp1Dot0Message): ThrottledOrder {
    return new ThrottledOrder(parseOrderId(message));
  }

  public async handle(): Promise<void> {
    const throttling: ThrottlingRecord = this.records.throttling;

    ++throttling.active;
    throttling.maxActive = Math.max(throttling.maxActive, throttling.active);

    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 20);
    });

    --throttling.active;
  }
}

@CommandHandler({
  command: UnsettledOrder,
  transports: [
    new Amqp1Dot0TransportDeclaration({
      address: 'orders.unsettled',
      connectionIdentifier: PEER,
    }),
  ],
})
class UnsettledOrderHandler implements Amqp1Dot0MessageHandler<UnsettledOrder> {
  public deserialize(): undefined {
    return undefined;
  }

  public handle(): void {
    throw new Error('Unexpected handle() call');
  }
}

const subjectSerializer: Amqp1Dot0Serializer = {
  serialize: (command: object): Amqp1Dot0Message => ({
    body: {
      kind: 'data',
      sections: [Buffer.from(JSON.stringify(command), 'utf8')],
    },
    properties: { subject: command.constructor.name },
  }),
};

function buildConnections(
  port: number,
  options: ConnectionsOptions = {},
): Amqp1Dot0ConnectionConfig[] {
  const connectionOptions: Amqp1Dot0ConnectionConfig['connectionOptions'] = {
    host: '127.0.0.1',
    port,
    reconnect: options.reconnect ?? false,
    ...(options.sessionBufferSize === undefined
      ? {}
      : { sessionBufferSize: options.sessionBufferSize }),
  };

  return [
    {
      connectionOptions,
      identifier: PEER,
      listenersEnabled: options.listenersEnabled ?? false,
      receiverOptions: { creditWindow: 2 },
      serializers: new Map([['orders.mixed', subjectSerializer]]),
    },
    {
      connectionOptions,
      identifier: REFUSING_PEER,
      listenersEnabled: false,
    },
  ];
}

function buildLoggerMock(): Mocked<Logger> {
  return {
    debug: vitest.fn(),
    error: vitest.fn(),
    http: vitest.fn(),
    info: vitest.fn(),
    log: vitest.fn(),
    silly: vitest.fn(),
    verbose: vitest.fn(),
    warn: vitest.fn(),
  };
}

async function captureError(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error: unknown) {
    return error;
  }

  return undefined;
}

function createCleanup(): Cleanup {
  const closables: Closable[] = [];

  return {
    close: async (): Promise<void> => {
      await closeAll(closables);
    },
    track: <T extends Closable>(value: T): T => {
      closables.push(value);

      return value;
    },
  };
}

async function closeAll(closables: readonly Closable[]): Promise<void> {
  const failures: unknown[] = [];

  for (const closable of closables) {
    try {
      await closable.close();
    } catch (error: unknown) {
      failures.push(error);
    }
  }

  if (failures.length > 0) {
    throw new AggregateError(failures, 'Failed to close AMQP test fixtures');
  }
}

async function sleep(milliseconds: number): Promise<void> {
  await new Promise<void>((resolve: () => void): void => {
    setTimeout(resolve, milliseconds);
  });
}

async function waitUntil(predicate: () => boolean): Promise<void> {
  await vitest.waitFor((): void => {
    if (!predicate()) {
      throw new Error('Condition not met yet');
    }
  });
}

async function startPeer(cleanup: Cleanup): Promise<AmqpTestPeer> {
  const peer: AmqpTestPeer = cleanup.track(await AmqpTestPeer.start());

  peer.refuseLinks('orders.refused');
  peer.setIncomingOutcome('orders.peer-rejected', 'reject');
  peer.setIncomingOutcome('orders.unsettled', 'hold');

  return peer;
}

async function startProducer(
  cleanup: Cleanup,
  peer: AmqpTestPeer,
  options: Partial<Amqp1Dot0TransportProviderOptions> = {},
): Promise<ProducerSetup> {
  const transport: Amqp1Dot0TransportProvider = cleanup.track(
    new Amqp1Dot0TransportProvider({
      connections: buildConnections(peer.port),
      logger: false,
      ...options,
    }),
  );
  const cqrsProvider: CqrsProvider = new CqrsProvider([transport], {
    logger: false,
  });

  await cqrsProvider.provide(new Container());

  return {
    commandBus: cqrsProvider.getCommandBus(),
    eventBus: cqrsProvider.getEventBus(),
    transport,
  };
}

async function startConsumer(
  cleanup: Cleanup,
  peer: AmqpTestPeer,
): Promise<ConsumerSetup> {
  const records: OrderRecords = buildOrderRecords();
  const transport: Amqp1Dot0TransportProvider = cleanup.track(
    new Amqp1Dot0TransportProvider({
      connections: buildConnections(peer.port, { listenersEnabled: true }),
      logger: false,
    }),
  );
  const cqrsProvider: CqrsProvider = new CqrsProvider([transport], {
    logger: false,
  });
  const container: Container = new Container();

  container.bind(orderRecordsServiceIdentifier).toConstantValue(records);
  container
    .bind(eventBusServiceIdentifier)
    .toDynamicValue((): EventBus => cqrsProvider.getEventBus());

  const handlerTypes: Newable[] = [
    OrderArchivedHandler,
    AuditCreateOrderHandler,
    CancelOrderHandler,
    CreateOrderHandler,
    EarlyOrderHandler,
    FailingOrderHandler,
    OrderLoggedHandler,
    OrderPaidHandler,
    OrderShippedHandler,
    PeerRejectedOrderHandler,
    RefundOrderHandler,
    RefusedOrderHandler,
    ThrottledOrderHandler,
    UnclaimedOrderHandler,
    UnsettledOrderHandler,
  ];

  for (const handlerType of handlerTypes) {
    container.bind(handlerType).toSelf();
  }

  await cqrsProvider.provide(container);

  return { records, transport };
}

describe(Amqp1Dot0TransportProvider, () => {
  describe('having a message queued before the consumer was provided', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let consumer: ConsumerSetup;
    let dispositions: AmqpTestPeerDisposition[];

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer);

      await producer.commandBus.send(new EarlyOrder('order-early'));
      await peer.waitForQueuedMessages('orders.early', 1);

      consumer = await startConsumer(cleanup, peer);
      dispositions = await peer.waitForDispositions('orders.early', 1);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should handle the message once the CQRS provider finished providing', () => {
      expect(consumer.records.earlyOrderIds).toStrictEqual(['order-early']);
      expect(
        dispositions.map(
          (disposition: AmqpTestPeerDisposition) => disposition.outcome,
        ),
      ).toStrictEqual(['accepted']);
    });

    it('should let the handler use the event bus', () => {
      expect(consumer.records.loggedOrderIds).toStrictEqual(['order-early']);
    });
  });

  describe('having two handlers for the same command on the same address', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let consumer: ConsumerSetup;
    let dispositions: AmqpTestPeerDisposition[];

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer);
      consumer = await startConsumer(cleanup, peer);

      await producer.commandBus.send(new CreateOrder('order-1'));

      dispositions = await peer.waitForDispositions('orders.create', 1);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should send a single JSON message', () => {
      expect(dispositions).toHaveLength(1);
      expect(dispositions[0]?.message?.content_type).toBe('application/json');
    });

    it('should handle the command built by the handler deserializer', () => {
      expect(consumer.records.createdOrders).toStrictEqual([
        new CreateOrder('order-1'),
      ]);
    });

    it('should dispatch the message to every handler', () => {
      expect(consumer.records.auditedOrderIds).toStrictEqual(['order-1']);
    });

    it('should accept the message', () => {
      expect(dispositions[0]?.outcome).toBe('accepted');
    });
  });

  describe('having an event handler for the AMQP 1.0 transport', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let consumer: ConsumerSetup;
    let dispositions: AmqpTestPeerDisposition[];
    let sendResult: unknown;

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer);
      consumer = await startConsumer(cleanup, peer);

      sendResult = producer.eventBus.send(new OrderShipped('order-9'));

      dispositions = await peer.waitForDispositions('orders.shipped', 1);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should return undefined from the event bus', () => {
      expect(sendResult).toBeUndefined();
    });

    it('should handle the event built by the handler deserializer', () => {
      expect(consumer.records.shippedOrderIds).toStrictEqual(['order-9']);
    });

    it('should accept the message', () => {
      expect(dispositions[0]?.outcome).toBe('accepted');
    });
  });

  describe('having transports declared on an event and a command without handlers', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;

    beforeAll(async () => {
      peer = await startPeer(cleanup);

      // Its connection listens, so it would drain both addresses if message
      // routes opened receivers.
      await startConsumer(cleanup, peer);

      producer = await startProducer(cleanup, peer);

      producer.eventBus.send(new OrderPlaced('order-10'));
      await producer.commandBus.send(new IssueInvoice('order-10'));

      await peer.waitForQueuedMessages('orders.placed', 1);
      await peer.waitForQueuedMessages('invoices.issue', 1);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should publish the event', () => {
      expect(peer.getReceivedMessages('orders.placed')).toHaveLength(1);
    });

    it('should send the command', () => {
      expect(peer.getReceivedMessages('invoices.issue')).toHaveLength(1);
    });

    it('should not consume from either address', () => {
      expect(peer.getQueuedMessages('orders.placed')).toHaveLength(1);
      expect(peer.getQueuedMessages('invoices.issue')).toHaveLength(1);
    });
  });

  describe('having an event declaring where it is published and a handler declaring where it is consumed', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let consumer: ConsumerSetup;
    let queueMessageCountAfterPublish: number;

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      consumer = await startConsumer(cleanup, peer);
      producer = await startProducer(cleanup, peer);

      producer.eventBus.send(new OrderArchived('order-12'));

      await peer.waitForQueuedMessages('orders.archived.fanout', 1);

      queueMessageCountAfterPublish = peer.getReceivedMessages(
        'orders.archived.queue',
      ).length;

      producer.eventBus.send(new OrderArchivedCopy('order-12'));

      await waitUntil(
        (): boolean => consumer.records.archivedOrderIds.length > 0,
      );
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should publish the event to the event address only', () => {
      expect(peer.getReceivedMessages('orders.archived.fanout')).toHaveLength(
        1,
      );
      expect(queueMessageCountAfterPublish).toBe(0);
    });

    it('should not consume from the event address', () => {
      expect(peer.getQueuedMessages('orders.archived.fanout')).toHaveLength(1);
    });

    it('should handle the event received on the handler address', () => {
      expect(consumer.records.archivedOrderIds).toStrictEqual(['order-12']);
    });
  });

  describe('having the same destination declared on an event and on its handler', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let consumer: ConsumerSetup;

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer);
      consumer = await startConsumer(cleanup, peer);

      producer.eventBus.send(new OrderPaid('order-11'));

      await peer.waitForDispositions('orders.paid', 1);
      await waitUntil((): boolean => consumer.records.paidOrderIds.length > 0);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should publish the event once', () => {
      expect(peer.getReceivedMessages('orders.paid')).toHaveLength(1);
    });

    it('should handle the event', () => {
      expect(consumer.records.paidOrderIds).toStrictEqual(['order-11']);
    });
  });

  describe('having handlers for different commands sharing an address with an address serializer', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let consumer: ConsumerSetup;
    let dispositions: AmqpTestPeerDisposition[];

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer);
      consumer = await startConsumer(cleanup, peer);

      await producer.commandBus.send(new CancelOrder('order-2'));

      dispositions = await peer.waitForDispositions('orders.mixed', 1);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should serialize the message with the address serializer', () => {
      expect(dispositions[0]?.message?.subject).toBe(CancelOrder.name);
    });

    it('should only handle the command in the handler that did not decline it', () => {
      expect(consumer.records.cancelledOrderIds).toStrictEqual(['order-2']);
      expect(consumer.records.refundedOrderIds).toStrictEqual([]);
    });

    it('should accept the message', () => {
      expect(dispositions[0]?.outcome).toBe('accepted');
    });
  });

  describe('having a failing handler', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let dispositions: AmqpTestPeerDisposition[];

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer);
      await startConsumer(cleanup, peer);

      await producer.commandBus.send(new FailingOrder('order-3'));

      dispositions = await peer.waitForDispositions('orders.failing', 1);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should reject the message without the error details', () => {
      expect(dispositions[0]?.outcome).toBe('rejected');
      expect(dispositions[0]?.error?.condition).toBe('amqp:internal-error');
      expect(dispositions[0]?.error?.description).toBe(
        'The handler failed to process the message',
      );
    });
  });

  describe('having every handler declining the message', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let dispositions: AmqpTestPeerDisposition[];

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer);
      await startConsumer(cleanup, peer);

      await producer.commandBus.send(new UnclaimedOrder('order-4'));

      dispositions = await peer.waitForDispositions('orders.unclaimed', 1);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should reject the message as not found', () => {
      expect(dispositions[0]?.outcome).toBe('rejected');
      expect(dispositions[0]?.error?.condition).toBe('amqp:not-found');
    });
  });

  describe('having a credit window of two messages and a slow handler', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let consumer: ConsumerSetup;
    let dispositions: AmqpTestPeerDisposition[];

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer);
      consumer = await startConsumer(cleanup, peer);

      await Promise.all(
        ['a', 'b', 'c', 'd', 'e', 'f'].map(
          async (orderId: string): Promise<void> =>
            producer.commandBus.send(new ThrottledOrder(orderId)),
        ),
      );

      dispositions = await peer.waitForDispositions('orders.throttled', 6);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should handle at most two messages at once', () => {
      expect(consumer.records.throttling.maxActive).toBe(2);
    });

    it('should accept every message', () => {
      expect(
        dispositions.map(
          (disposition: AmqpTestPeerDisposition) => disposition.outcome,
        ),
      ).toStrictEqual(Array(6).fill('accepted'));
    });
  });

  describe('having a peer rejecting the sent message', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let result: unknown;

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer);

      result = await captureError(async () =>
        producer.commandBus.send(new PeerRejectedOrder('order-5')),
      );
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should reject the send with the peer outcome', () => {
      expect(result).toStrictEqual(
        buildSendError(
          'AMQP 1.0 peer rejected the message sent to address "orders.peer-rejected" on connection "peer": amqp:precondition-failed - Address "orders.peer-rejected" rejects every message',
          { address: 'orders.peer-rejected', reason: 'rejected' },
        ),
      );
    });
  });

  describe('having a peer refusing a listened address', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let transport: Amqp1Dot0TransportProvider;
    let result: unknown;
    let sendResult: unknown;

    beforeAll(async () => {
      peer = await startPeer(cleanup);

      transport = cleanup.track(
        new Amqp1Dot0TransportProvider({
          connections: buildConnections(peer.port).map(
            (config: Amqp1Dot0ConnectionConfig): Amqp1Dot0ConnectionConfig => ({
              ...config,
              listenersEnabled: config.identifier === REFUSING_PEER,
            }),
          ),
          logger: false,
        }),
      );

      result = await captureError(async () =>
        new CqrsProvider([transport], { logger: false }).provide(
          new Container(),
        ),
      );

      sendResult = await captureError(async () =>
        transport.send(new RefusedOrder(), {
          address: 'orders.refused',
          connectionIdentifier: REFUSING_PEER,
        }),
      );
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should fail to provide', () => {
      expect(result).toStrictEqual(
        new Error(
          'Failed to open AMQP 1.0 receiver for address "orders.refused" on connection "refusing-peer" (receiver_error): amqp:not-found - Address "orders.refused" is refused',
        ),
      );
    });

    it('should leave the transport closed', () => {
      expect(sendResult).toStrictEqual(
        new Amqp1Dot0SendError('AMQP 1.0 transport is closed', {
          attempts: 0,
          inDoubt: false,
          params: {
            address: 'orders.refused',
            connectionIdentifier: REFUSING_PEER,
          },
          reason: 'closed',
        }),
      );
    });
  });

  describe('having an unreachable peer', () => {
    let result: unknown;

    beforeAll(async () => {
      const unreachablePeer: AmqpTestPeer = await AmqpTestPeer.start();
      const unreachablePort: number = unreachablePeer.port;

      await unreachablePeer.close();

      result = await captureError(async () =>
        new CqrsProvider(
          [
            new Amqp1Dot0TransportProvider({
              connections: buildConnections(unreachablePort),
              logger: false,
            }),
          ],
          { logger: false },
        ).provide(new Container()),
      );
    });

    it('should fail to provide', () => {
      expect(result).toBeInstanceOf(Error);
      expect(result).toHaveProperty(
        'message',
        expect.stringMatching(
          /^Failed to open AMQP 1\.0 connection "(peer|refusing-peer)" \(disconnected\): connect ECONNREFUSED/,
        ),
      );
    });
  });

  describe('having a send awaiting settlement when the peer closes the connection with a fatal error', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let result: unknown;
    let nextResult: unknown;

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer, {
        connections: buildConnections(peer.port, {
          reconnect: { initialDelay: 50, maxDelay: 50 },
        }),
      });

      const sendResult: Promise<unknown> = captureError(async () =>
        producer.commandBus.send(new UnsettledOrder('order-6')),
      );

      await peer.waitForReceivedMessages('orders.unsettled', 1);

      peer.closeConnections({
        condition: 'amqp:internal-error',
        description: 'Broker shutdown',
      });

      result = await sendResult;
      nextResult = await captureError(async () =>
        producer.commandBus.send(new CreateOrder('order-7')),
      );
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should reject the pending send', () => {
      expect(result).toStrictEqual(
        buildSendError(
          'AMQP 1.0 connection "peer" is down and will not reconnect: amqp:internal-error - Broker shutdown',
          {
            address: 'orders.unsettled',
            inDoubt: true,
            reason: 'disconnected',
          },
        ),
      );
    });

    it('should reject later sends right away', () => {
      expect(nextResult).toStrictEqual(
        buildSendError(
          'AMQP 1.0 connection "peer" is down and will not reconnect: amqp:internal-error - Broker shutdown',
          { address: 'orders.create', reason: 'disconnected' },
        ),
      );
    });
  });

  describe('having a peer forcing the connection to close', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let result: unknown;

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      producer = await startProducer(cleanup, peer, {
        connections: buildConnections(peer.port, {
          reconnect: { initialDelay: 50, maxDelay: 50 },
        }),
      });

      peer.closeConnections({
        condition: 'amqp:connection:forced',
        description: 'Broker restart',
      });

      await peer.waitForOpenedConnections(4);

      result = await captureError(async () =>
        producer.commandBus.send(new CreateOrder('order-8')),
      );
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should reconnect and send the message', () => {
      expect(result).toBeUndefined();
      expect(peer.getQueuedMessages('orders.create')).toHaveLength(1);
    });
  });

  describe('having a send timeout and a peer that never settles', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let producer: ProducerSetup;
    let result: unknown;

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      peer.setIncomingOutcome('orders.unsettled', 'accept');
      producer = await startProducer(cleanup, peer, { sendTimeout: 1_000 });

      await producer.commandBus.send(new UnsettledOrder('order-established'));

      peer.setIncomingOutcome('orders.unsettled', 'hold');

      const sendResult: Promise<unknown> = captureError(async () =>
        producer.commandBus.send(new UnsettledOrder('order-9')),
      );

      void sendResult.catch((): undefined => undefined);

      await vitest.waitFor(
        (): void => {
          const received: number =
            peer.getReceivedMessages('orders.unsettled').length;

          if (received < 2) {
            throw new Error(
              `Timed out waiting for the held delivery on orders.unsettled; received ${received.toString()} of 2`,
            );
          }
        },
        { timeout: 2_000 },
      );

      result = await sendResult;
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should reject the send once the timeout elapses', () => {
      expect(result).toStrictEqual(
        buildSendError(
          'AMQP 1.0 send to address "orders.unsettled" on connection "peer" timed out after 1000ms',
          { address: 'orders.unsettled', inDoubt: true, reason: 'timeout' },
        ),
      );
    });
  });

  describe('having a transport closed while waiting to reconnect', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let openedConnectionsBeforeClose: number;
    let openedConnectionsBeforeDrop: number;

    beforeAll(async () => {
      peer = await startPeer(cleanup);

      const loggerMock: Mocked<Logger> = buildLoggerMock();
      const transport: Amqp1Dot0TransportProvider = cleanup.track(
        new Amqp1Dot0TransportProvider({
          connections: buildConnections(peer.port, {
            reconnect: { initialDelay: 300, maxDelay: 300 },
          }),
          logger: loggerMock,
        }),
      );

      await new CqrsProvider([transport], { logger: false }).provide(
        new Container(),
      );

      openedConnectionsBeforeDrop = peer.openedConnectionCount;

      peer.dropConnections();

      await waitUntil((): boolean => loggerMock.warn.mock.calls.length === 2);

      openedConnectionsBeforeClose = peer.openedConnectionCount;

      await transport.close();

      await sleep(500);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should not reconnect', () => {
      expect(openedConnectionsBeforeClose).toBe(openedConnectionsBeforeDrop);
      expect(peer.openedConnectionCount).toBe(openedConnectionsBeforeDrop);
    });
  });

  describe('having a peer that modifies one delivery and releases another', () => {
    const cleanup: Cleanup = createCleanup();
    let modified: unknown;
    let peer: AmqpTestPeer;
    let released: unknown;

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      peer.setIncomingOutcome('orders.create', 'modified');

      const producer: ProducerSetup = await startProducer(cleanup, peer);

      modified = await captureError(async () =>
        producer.commandBus.send(new CreateOrder('order-modified')),
      );

      peer.setIncomingOutcome('orders.create', 'release');

      released = await captureError(async () =>
        producer.commandBus.send(new CreateOrder('order-released')),
      );
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should report the modified disposition', () => {
      expect(modified).toStrictEqual(
        buildSendError(
          'AMQP 1.0 peer modified the message sent to address "orders.create" on connection "peer"',
          { address: 'orders.create', reason: 'modified' },
        ),
      );
    });

    it('should report the released disposition', () => {
      expect(released).toStrictEqual(
        buildSendError(
          'AMQP 1.0 peer released the message sent to address "orders.create" on connection "peer"',
          { address: 'orders.create', reason: 'released' },
        ),
      );
    });
  });

  describe('having a send retry policy and a peer releasing the first published event', () => {
    const cleanup: Cleanup = createCleanup();
    let onSendFailureMock: Mock<(failure: Amqp1Dot0SendFailure) => void>;
    let peer: AmqpTestPeer;

    beforeAll(async () => {
      onSendFailureMock = vitest.fn();
      peer = await startPeer(cleanup);
      peer.setIncomingOutcome('orders.shipped', 'release');

      const producer: ProducerSetup = await startProducer(cleanup, peer, {
        onSendFailure: onSendFailureMock,
        sendRetry: { backoff: (): number => 200 },
      });

      producer.eventBus.send(new OrderShipped('order-retried'));

      await peer.waitForReceivedMessages('orders.shipped', 1);

      peer.setIncomingOutcome('orders.shipped', 'accept');

      await producer.transport.close({ drainTimeout: 5_000 });
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should deliver the event on the next attempt', () => {
      expect(peer.getReceivedMessages('orders.shipped')).toHaveLength(2);
      expect(peer.getQueuedMessages('orders.shipped')).toHaveLength(1);
    });

    it('should not call onSendFailure()', () => {
      expect(onSendFailureMock).not.toHaveBeenCalled();
    });
  });

  describe('having a closed producer', () => {
    const cleanup: Cleanup = createCleanup();
    let peer: AmqpTestPeer;
    let result: unknown;

    beforeAll(async () => {
      peer = await startPeer(cleanup);

      const producer: ProducerSetup = await startProducer(cleanup, peer);

      await producer.transport.close();

      result = await captureError(async () =>
        producer.commandBus.send(new CreateOrder('order-10')),
      );
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should reject sends', () => {
      expect(result).toStrictEqual(
        buildSendError('AMQP 1.0 transport is closed', {
          address: 'orders.create',
          attempts: 0,
          reason: 'closed',
        }),
      );
    });
  });

  describe('having a peer receiver that settles second', () => {
    const cleanup: Cleanup = createCleanup();
    let dispositions: readonly AmqpTestPeerReceiverDisposition[];
    let peer: AmqpTestPeer;

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      peer.setReceiverSettlesSecond('orders.create');

      const producer: ProducerSetup = await startProducer(cleanup, peer, {
        connections: buildConnections(peer.port, { sessionBufferSize: 2 }),
        sendTimeout: 2_000,
      });

      await Promise.all([
        producer.commandBus.send(new CreateOrder('second-1')),
        producer.commandBus.send(new CreateOrder('second-2')),
        producer.commandBus.send(new CreateOrder('second-3')),
      ]);
      await peer.waitForReceiverSettlements('orders.create', 3);

      dispositions = peer.getReceiverDispositions('orders.create');
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should resolve after each unsettled accepted disposition', () => {
      expect(dispositions).toStrictEqual([
        { address: 'orders.create', settled: false },
        { address: 'orders.create', settled: false },
        { address: 'orders.create', settled: false },
      ]);
      expect(peer.getQueuedMessages('orders.create')).toHaveLength(3);
    });
  });

  describe('having a full session buffer when the sender is closed', () => {
    const cleanup: Cleanup = createCleanup();
    let held: unknown[];
    let peer: AmqpTestPeer;

    beforeAll(async () => {
      peer = await startPeer(cleanup);
      peer.setIncomingOutcome('orders.create', 'hold');

      const producer: ProducerSetup = await startProducer(cleanup, peer, {
        connections: buildConnections(peer.port, { sessionBufferSize: 2 }),
        sendTimeout: 2_000,
      });
      const pending: Promise<unknown>[] = [
        captureError(async () =>
          producer.commandBus.send(new CreateOrder('held-1')),
        ),
        captureError(async () =>
          producer.commandBus.send(new CreateOrder('held-2')),
        ),
      ];

      void Promise.all(pending).catch((): undefined => undefined);

      await peer.waitForReceivedMessages('orders.create', 2);
      peer.closeIncomingLinks('orders.create');
      held = await Promise.all(pending);

      peer.setIncomingOutcome('orders.create', 'accept');

      await Promise.all([
        producer.commandBus.send(new CreateOrder('next-1')),
        producer.commandBus.send(new CreateOrder('next-2')),
        producer.commandBus.send(new CreateOrder('next-3')),
      ]);
    });

    afterAll(async () => {
      await cleanup.close();
    });

    it('should reject the unsettled sends', () => {
      expect(held).toStrictEqual([
        buildSendError(
          'AMQP 1.0 sender for address "orders.create" on connection "peer" was closed before the message was settled',
          { address: 'orders.create', inDoubt: true, reason: 'disconnected' },
        ),
        buildSendError(
          'AMQP 1.0 sender for address "orders.create" on connection "peer" was closed before the message was settled',
          { address: 'orders.create', inDoubt: true, reason: 'disconnected' },
        ),
      ]);
    });

    it('should send more than one session buffer on the replacement sender', () => {
      expect(peer.getReceivedMessages('orders.create')).toHaveLength(5);
    });
  });
});
