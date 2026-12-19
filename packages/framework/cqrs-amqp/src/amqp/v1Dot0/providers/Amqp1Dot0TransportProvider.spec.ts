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

vitest.mock(import('rhea'), () => ({
  default: {
    create_container: vitest.fn(),
  } as unknown as typeof rhea,
}));
vitest.mock(import('@inversifyjs/logger'));
vitest.mock(import('../serializers/Amqp1Dot0JsonSerializer.js'));

import {
  type HandlerConfig,
  type MessageRouteConfig,
  type TransportProviderConfig,
} from '@inversifyjs/framework-cqrs';
import { ConsoleLogger, type Logger } from '@inversifyjs/logger';
import { Container, type ServiceIdentifier } from 'inversify';
import rhea, { type Message, type Container as RheaContainer } from 'rhea';

import {
  buildRemoteState,
  type FakeRheaConnection,
  FakeRheaContainer,
  type FakeRheaIncomingDelivery,
  type FakeRheaLink,
  type FakeRheaSentMessage,
} from '../../../test/rhea/FakeRheaContainer.js';
import { amqp1Dot0TransportIdentifier } from '../data/amqp1Dot0TransportIdentifier.js';
import { Amqp1Dot0TransportDeclaration } from '../declarations/Amqp1Dot0TransportDeclaration.js';
import { Amqp1Dot0SendError } from '../errors/Amqp1Dot0SendError.js';
import { type Amqp1Dot0ConnectionConfig } from '../models/Amqp1Dot0ConnectionConfig.js';
import { type Amqp1Dot0Message } from '../models/Amqp1Dot0Message.js';
import { type Amqp1Dot0MessageHandler } from '../models/Amqp1Dot0MessageHandler.js';
import { type Amqp1Dot0SendFailure } from '../models/Amqp1Dot0SendFailure.js';
import { type Amqp1Dot0SendRetryOptions } from '../models/Amqp1Dot0SendRetryOptions.js';
import { type Amqp1Dot0Serializer } from '../models/Amqp1Dot0Serializer.js';
import { type Amqp1Dot0TransportParams } from '../models/Amqp1Dot0TransportParams.js';
import { type Amqp1Dot0TransportProviderOptions } from '../models/Amqp1Dot0TransportProviderOptions.js';
import { Amqp1Dot0JsonSerializer } from '../serializers/Amqp1Dot0JsonSerializer.js';
import { Amqp1Dot0TransportProvider } from './Amqp1Dot0TransportProvider.js';

class CreateOrder {
  constructor(public readonly orderId: string) {}
}

class CancelOrder {
  constructor(public readonly orderId: string) {}
}

class CreateOrderHandler {}

class AuditOrderHandler {}

class CancelOrderHandler {}

interface ProviderSetup {
  readonly provider: Amqp1Dot0TransportProvider;
  readonly rheaContainer: FakeRheaContainer;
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

function buildValueMessage(value: string): Amqp1Dot0Message {
  return { body: { kind: 'value', value } };
}

function buildHandlerMock(): Mocked<Amqp1Dot0MessageHandler> {
  return {
    deserialize: vitest.fn(),
    handle: vitest.fn(),
  };
}

function buildSerializerMock(): Mocked<Amqp1Dot0Serializer> {
  return {
    serialize: vitest.fn(),
  };
}

function buildConnectionConfig(
  identifier: string,
  overrides: Partial<Amqp1Dot0ConnectionConfig> = {},
): Amqp1Dot0ConnectionConfig {
  return {
    connectionOptions: { host: identifier, port: 5672 },
    identifier,
    ...overrides,
  };
}

function buildHandlerConfig(input: {
  address: string;
  connectionIdentifier: string;
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  handler: Function;
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  messageType: Function;
  serviceIdentifier?: ServiceIdentifier;
}): HandlerConfig {
  return {
    handler: input.handler,
    message: {
      identifier: undefined,
      type: input.messageType,
    },
    serviceIdentifier: input.serviceIdentifier,
    transport: new Amqp1Dot0TransportDeclaration({
      address: input.address,
      connectionIdentifier: input.connectionIdentifier,
    }),
  };
}

/**
 * The lists CqrsProvider passes when no message declares this transport:
 * each message is sent where its handlers receive it.
 */
function routedThroughHandlers(
  configs: HandlerConfig[],
): [HandlerConfig[], MessageRouteConfig[]] {
  return [
    configs,
    configs.map(
      ({ message, transport }: HandlerConfig): MessageRouteConfig => ({
        message,
        transport,
      }),
    ),
  ];
}

function buildMessageRouteConfig(input: {
  address: string;
  connectionIdentifier: string;
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  messageType: Function;
}): MessageRouteConfig {
  return {
    message: {
      identifier: undefined,
      type: input.messageType,
    },
    transport: new Amqp1Dot0TransportDeclaration({
      address: input.address,
      connectionIdentifier: input.connectionIdentifier,
    }),
  };
}

function buildProvider(
  options: Amqp1Dot0TransportProviderOptions,
): ProviderSetup {
  const rheaContainer: FakeRheaContainer = new FakeRheaContainer();

  vitest
    .mocked(rhea.create_container)
    .mockReturnValueOnce(rheaContainer as unknown as RheaContainer);

  return {
    provider: new Amqp1Dot0TransportProvider({ logger: false, ...options }),
    rheaContainer,
  };
}

function buildSendErrorFixture(
  message: string,
  options: {
    attempts?: number;
    inDoubt?: boolean;
    params?: Amqp1Dot0TransportParams;
    reason: Amqp1Dot0SendError['reason'];
  },
): Amqp1Dot0SendError {
  const attempts: number = options.attempts ?? 1;

  return new Amqp1Dot0SendError(message, {
    attempts,
    cause: attempts === 0 ? undefined : new Error(message),
    inDoubt: options.inDoubt ?? false,
    params: options.params ?? {
      address: 'orders.create',
      connectionIdentifier: 'primary',
    },
    reason: options.reason,
  });
}

async function captureError(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error: unknown) {
    return error;
  }

  return undefined;
}

async function waitUntil(predicate: () => boolean): Promise<void> {
  await vitest.waitFor((): void => {
    if (!predicate()) {
      throw new Error('Condition not met yet');
    }
  });
}

function blockEventLoop(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

async function flushMicrotasks(): Promise<void> {
  for (let i: number = 0; i < 100; ++i) {
    await Promise.resolve();
  }
}

async function flushImmediates(): Promise<void> {
  await new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

function createOrderOnPrimary(
  overrides: Partial<Parameters<typeof buildHandlerConfig>[0]> = {},
): HandlerConfig {
  return buildHandlerConfig({
    address: 'orders.create',
    connectionIdentifier: 'primary',
    handler: CreateOrderHandler,
    messageType: CreateOrder,
    ...overrides,
  });
}

describe(Amqp1Dot0TransportProvider, () => {
  describe('.constructor', () => {
    describe('having duplicated connection identifiers', () => {
      let optionsFixture: Amqp1Dot0TransportProviderOptions;

      beforeAll(() => {
        optionsFixture = {
          connections: [
            buildConnectionConfig('primary'),
            buildConnectionConfig('primary'),
          ],
        };
      });

      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          try {
            new Amqp1Dot0TransportProvider(optionsFixture);
          } catch (error: unknown) {
            result = error;
          }
        });

        it('should throw an Error', () => {
          expect(result).toBeInstanceOf(Error);
          expect((result as Error).message).toBe(
            'Duplicated AMQP 1.0 connection identifier "primary"',
          );
        });
      });
    });

    describe.each<[string, number]>([
      ['a zero credit window', 0],
      ['a negative credit window', -1],
      ['a fractional credit window', 1.5],
    ])('having %s', (_: string, creditWindow: number) => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          try {
            new Amqp1Dot0TransportProvider({
              connections: [
                buildConnectionConfig('primary', {
                  receiverOptions: { creditWindow },
                }),
              ],
            });
          } catch (error: unknown) {
            result = error;
          }
        });

        it('should throw an Error', () => {
          expect(result).toBeInstanceOf(Error);
          expect((result as Error).message).toBe(
            'AMQP 1.0 creditWindow must be a positive integer (connection "primary")',
          );
        });
      });
    });

    describe.each<[string, number]>([
      ['a zero send timeout', 0],
      ['a negative send timeout', -1],
      ['a fractional send timeout', 1.5],
    ])('having %s', (_: string, sendTimeout: number) => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          try {
            new Amqp1Dot0TransportProvider({
              connections: [buildConnectionConfig('primary')],
              sendTimeout,
            });
          } catch (error: unknown) {
            result = error;
          }
        });

        it('should throw an Error', () => {
          expect(result).toStrictEqual(
            new Error('AMQP 1.0 sendTimeout must be a positive integer'),
          );
        });
      });
    });

    describe('having a send timeout above the timer limit', () => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          try {
            new Amqp1Dot0TransportProvider({
              connections: [buildConnectionConfig('primary')],
              sendTimeout: 2_147_483_648,
            });
          } catch (error: unknown) {
            result = error;
          }
        });

        it('should throw an Error', () => {
          expect(result).toStrictEqual(
            new Error(
              'AMQP 1.0 sendTimeout must be at most 2147483647 milliseconds',
            ),
          );
        });
      });
    });

    describe.each<[string, Amqp1Dot0SendRetryOptions, string]>([
      [
        'a zero sendRetry.maxAttempts',
        { maxAttempts: 0 },
        'AMQP 1.0 sendRetry.maxAttempts must be a positive integer',
      ],
      [
        'a fractional sendRetry.maxPendingRetries',
        { maxPendingRetries: 1.5 },
        'AMQP 1.0 sendRetry.maxPendingRetries must be a positive integer',
      ],
      [
        'a negative sendRetry.maxElapsedTime',
        { maxElapsedTime: -1 },
        'AMQP 1.0 sendRetry.maxElapsedTime must be a positive integer',
      ],
    ])(
      'having %s',
      (
        _: string,
        sendRetry: Amqp1Dot0SendRetryOptions,
        expectedMessage: string,
      ) => {
        describe('when called', () => {
          let result: unknown;

          beforeAll(() => {
            try {
              new Amqp1Dot0TransportProvider({
                connections: [buildConnectionConfig('primary')],
                sendRetry,
              });
            } catch (error: unknown) {
              result = error;
            }
          });

          it('should throw an Error', () => {
            expect(result).toStrictEqual(new Error(expectedMessage));
          });
        });
      },
    );

    describe('having options without logger and serializer', () => {
      let optionsFixture: Amqp1Dot0TransportProviderOptions;

      beforeAll(() => {
        optionsFixture = {
          connections: [buildConnectionConfig('primary')],
        };
      });

      describe('when called', () => {
        beforeAll(() => {
          vitest
            .mocked(rhea.create_container)
            .mockReturnValueOnce(
              new FakeRheaContainer() as unknown as RheaContainer,
            );

          new Amqp1Dot0TransportProvider(optionsFixture);
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should call rhea.create_container()', () => {
          expect(rhea.create_container).toHaveBeenCalledExactlyOnceWith();
        });

        it('should instantiate a ConsoleLogger', () => {
          expect(ConsoleLogger).toHaveBeenCalledExactlyOnceWith();
        });

        it('should instantiate an Amqp1Dot0JsonSerializer', () => {
          expect(Amqp1Dot0JsonSerializer).toHaveBeenCalledExactlyOnceWith();
        });
      });
    });

    describe('having a logger', () => {
      let loggerMock: Mocked<Logger>;

      beforeAll(() => {
        loggerMock = buildLoggerMock();
      });

      describe('when called, and the rhea container emits errors', () => {
        beforeAll(() => {
          const { rheaContainer }: ProviderSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
            logger: loggerMock,
          });

          rheaContainer.emit('error', new Error('Unexpected frame'));
          rheaContainer.emit('sender_error', {
            sender: {
              error: { condition: 'amqp:not-allowed', description: 'Denied' },
            },
          });
          rheaContainer.emit('disconnected', {});
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should call logger.error()', () => {
          expect(loggerMock.error).toHaveBeenCalledTimes(2);
          expect(loggerMock.error).toHaveBeenNthCalledWith(
            1,
            'AMQP 1.0 transport error: Unexpected frame',
          );
          expect(loggerMock.error).toHaveBeenNthCalledWith(
            2,
            'AMQP 1.0 sender link failed: amqp:not-allowed - Denied',
          );
        });
      });
    });
  });

  describe('.getIdentifier', () => {
    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = buildProvider({ connections: [] }).provider.getIdentifier();
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should return the AMQP 1.0 transport identifier', () => {
        expect(result).toBe(amqp1Dot0TransportIdentifier);
      });
    });
  });

  describe('.getConfigList', () => {
    describe('having a non initialized provider', () => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          result = Array.from(
            buildProvider({ connections: [] }).provider.getConfigList(),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should return an empty list', () => {
          expect(result).toStrictEqual([]);
        });
      });
    });

    describe('having a provider initialized with overlapping declarations', () => {
      let providerSetup: ProviderSetup;

      beforeAll(async () => {
        providerSetup = buildProvider({
          connections: [
            buildConnectionConfig('primary'),
            buildConnectionConfig('secondary'),
          ],
        });

        await providerSetup.provider.initialize(
          new Container(),
          ...routedThroughHandlers([
            createOrderOnPrimary(),
            createOrderOnPrimary({ handler: AuditOrderHandler }),
            createOrderOnPrimary({ connectionIdentifier: 'secondary' }),
            buildHandlerConfig({
              address: 'orders.cancel',
              connectionIdentifier: 'primary',
              handler: CancelOrderHandler,
              messageType: CancelOrder,
            }),
          ]),
        );
      });

      afterAll(async () => {
        await providerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          result = Array.from(providerSetup.provider.getConfigList());
        });

        it('should return one config per command type, connection and address', () => {
          const expected: TransportProviderConfig<Amqp1Dot0TransportParams>[] =
            [
              {
                params: {
                  address: 'orders.create',
                  connectionIdentifier: 'primary',
                },
                type: CreateOrder,
              },
              {
                params: {
                  address: 'orders.create',
                  connectionIdentifier: 'secondary',
                },
                type: CreateOrder,
              },
              {
                params: {
                  address: 'orders.cancel',
                  connectionIdentifier: 'primary',
                },
                type: CancelOrder,
              },
            ];

          expect(result).toStrictEqual(expected);
        });
      });
    });

    describe('having two message types published to the same address', () => {
      let providerSetup: ProviderSetup;

      beforeAll(async () => {
        providerSetup = buildProvider({
          connections: [buildConnectionConfig('primary')],
        });

        await providerSetup.provider.initialize(
          new Container(),
          ...routedThroughHandlers([
            createOrderOnPrimary(),
            buildHandlerConfig({
              address: 'orders.create',
              connectionIdentifier: 'primary',
              handler: CancelOrderHandler,
              messageType: CancelOrder,
            }),
          ]),
        );
      });

      afterAll(async () => {
        await providerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when called', () => {
        let result: TransportProviderConfig<Amqp1Dot0TransportParams>[];

        beforeAll(() => {
          result = Array.from(providerSetup.provider.getConfigList());
        });

        it('should share one params object between both types', () => {
          expect(result.map(({ type }) => type)).toStrictEqual([
            CreateOrder,
            CancelOrder,
          ]);
          expect(result[0]?.params).toBe(result[1]?.params);
        });
      });
    });

    describe('having a provider initialized with message routes, one of them on a handler destination', () => {
      let providerSetup: ProviderSetup;

      beforeAll(async () => {
        providerSetup = buildProvider({
          connections: [buildConnectionConfig('primary')],
        });

        await providerSetup.provider.initialize(
          new Container(),
          [createOrderOnPrimary()],
          [
            buildMessageRouteConfig({
              address: 'orders.create',
              connectionIdentifier: 'primary',
              messageType: CreateOrder,
            }),
            buildMessageRouteConfig({
              address: 'orders.cancel',
              connectionIdentifier: 'primary',
              messageType: CancelOrder,
            }),
          ],
        );
      });

      afterAll(async () => {
        await providerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          result = Array.from(providerSetup.provider.getConfigList());
        });

        it('should return one config per message type, connection and address', () => {
          const expected: TransportProviderConfig<Amqp1Dot0TransportParams>[] =
            [
              {
                params: {
                  address: 'orders.create',
                  connectionIdentifier: 'primary',
                },
                type: CreateOrder,
              },
              {
                params: {
                  address: 'orders.cancel',
                  connectionIdentifier: 'primary',
                },
                type: CancelOrder,
              },
            ];

          expect(result).toStrictEqual(expected);
        });
      });
    });
  });

  describe('.initialize', () => {
    describe('having a message route of another transport', () => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(async () => {
          const { provider }: ProviderSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          result = await captureError(async () =>
            provider.initialize(
              new Container(),
              [],
              [
                {
                  message: {
                    identifier: undefined,
                    type: CreateOrder,
                  },
                  transport: { identifier: Symbol('another-transport') },
                },
              ],
            ),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect(result).toBeInstanceOf(Error);
          expect((result as Error).message).toBe(
            'Message "CreateOrder" is routed to the AMQP 1.0 transport without an AMQP 1.0 transport declaration',
          );
        });
      });
    });

    describe('having a message route with an unknown connection identifier', () => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(async () => {
          const { provider }: ProviderSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          result = await captureError(async () =>
            provider.initialize(
              new Container(),
              [],
              [
                buildMessageRouteConfig({
                  address: 'orders.create',
                  connectionIdentifier: 'missing',
                  messageType: CreateOrder,
                }),
              ],
            ),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect(result).toBeInstanceOf(Error);
          expect((result as Error).message).toBe(
            'AMQP 1.0 connection "missing" is not registered (declared by message "CreateOrder")',
          );
        });
      });
    });

    describe('having listeners and a message route', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [
              buildConnectionConfig('primary', {
                listenersEnabled: true,
              }),
            ],
          });

          await providerSetup.provider.initialize(
            new Container(),
            [],
            [
              buildMessageRouteConfig({
                address: 'orders.create',
                connectionIdentifier: 'primary',
                messageType: CreateOrder,
              }),
            ],
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should connect', () => {
          expect(providerSetup.rheaContainer.connect).toHaveBeenCalledTimes(1);
        });

        it('should not open a receiver', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').open_receiver,
          ).not.toHaveBeenCalled();
        });
      });
    });

    describe('having listeners on one connection, a handler route there and a message route on another', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [
              buildConnectionConfig('primary'),
              buildConnectionConfig('secondary', {
                listenersEnabled: true,
              }),
            ],
          });

          await providerSetup.provider.initialize(
            new Container(),
            [
              createOrderOnPrimary({
                address: 'orders.create.queue',
                connectionIdentifier: 'secondary',
              }),
            ],
            [
              buildMessageRouteConfig({
                address: 'orders.create.fanout',
                connectionIdentifier: 'primary',
                messageType: CreateOrder,
              }),
            ],
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should connect both connections', () => {
          expect(providerSetup.rheaContainer.connect).toHaveBeenCalledTimes(2);
        });

        it('should receive from the handler route only', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').open_receiver,
          ).not.toHaveBeenCalled();
          expect(
            providerSetup.rheaContainer.getConnection('secondary')
              .open_receiver,
          ).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({
              source: expect.objectContaining({
                address: 'orders.create.queue',
              }),
            }),
          );
        });

        it('should send through the message route only', () => {
          const expected: TransportProviderConfig<Amqp1Dot0TransportParams>[] =
            [
              {
                params: {
                  address: 'orders.create.fanout',
                  connectionIdentifier: 'primary',
                },
                type: CreateOrder,
              },
            ];

          expect(
            Array.from(providerSetup.provider.getConfigList()),
          ).toStrictEqual(expected);
        });
      });
    });

    describe('having a handler route without listeners and no message route', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          await providerSetup.provider.initialize(
            new Container(),
            [createOrderOnPrimary()],
            [],
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should not connect', () => {
          expect(providerSetup.rheaContainer.connect).not.toHaveBeenCalled();
        });

        it('should not send through the handler route', () => {
          expect(
            Array.from(providerSetup.provider.getConfigList()),
          ).toStrictEqual([]);
        });
      });
    });

    describe('having a declaration of another transport', () => {
      let configFixture: HandlerConfig;

      beforeAll(() => {
        configFixture = {
          ...createOrderOnPrimary(),
          transport: { identifier: Symbol('another-transport') },
        };
      });

      describe('when called', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let sendResult: unknown;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          result = await captureError(async () =>
            providerSetup.provider.initialize(
              new Container(),
              ...routedThroughHandlers([configFixture]),
            ),
          );

          sendResult = await captureError(async () =>
            providerSetup.provider.send(new CreateOrder('order-1'), {
              address: 'orders.create',
              connectionIdentifier: 'primary',
            }),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should not connect', () => {
          expect(providerSetup.rheaContainer.connect).not.toHaveBeenCalled();
        });

        it('should throw an Error', () => {
          expect(result).toBeInstanceOf(Error);
          expect((result as Error).message).toBe(
            'Handler "CreateOrderHandler" for message "CreateOrder" is routed to the AMQP 1.0 transport without an AMQP 1.0 transport declaration',
          );
        });

        it('should leave the provider closed', () => {
          expect((sendResult as Error).message).toBe(
            'AMQP 1.0 transport is closed',
          );
        });
      });
    });

    describe('having a declaration with an unknown connection identifier', () => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(async () => {
          const { provider }: ProviderSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          result = await captureError(async () =>
            provider.initialize(
              new Container(),
              ...routedThroughHandlers([
                createOrderOnPrimary({ connectionIdentifier: 'missing' }),
              ]),
            ),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect(result).toBeInstanceOf(Error);
          expect((result as Error).message).toBe(
            'AMQP 1.0 connection "missing" is not registered (declared by handler "CreateOrderHandler" for message "CreateOrder")',
          );
        });
      });
    });

    describe('having declarations on one of two connections', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [
              buildConnectionConfig('primary', {
                connectionOptions: {
                  host: 'primary',
                  port: 5672,
                  reconnect: { initialDelay: 10, limit: 4, maxDelay: 20 },
                },
              }),
              buildConnectionConfig('secondary'),
            ],
          });

          result = await providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([createOrderOnPrimary()]),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should connect only the referenced connection without automatic reconnection', () => {
          expect(
            providerSetup.rheaContainer.connect,
          ).toHaveBeenCalledExactlyOnceWith({
            host: 'primary',
            hostname: 'primary',
            initial_reconnect_delay: 10,
            max_reconnect_delay: 20,
            port: 5672,
            reconnect: false,
            reconnect_limit: 4,
          });
        });

        it('should restore the configured reconnection once open', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').set_reconnect,
          ).toHaveBeenCalledExactlyOnceWith(true);
        });

        it('should return undefined', () => {
          expect(result).toBeUndefined();
        });
      });
    });

    describe('having a connection without reconnect option', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          await providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([createOrderOnPrimary()]),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should enable rhea reconnection once open', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').set_reconnect,
          ).toHaveBeenCalledExactlyOnceWith(true);
        });
      });
    });

    describe('having an initialized provider', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          await providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([]),
          );

          result = await captureError(async () =>
            providerSetup.provider.initialize(
              new Container(),
              ...routedThroughHandlers([]),
            ),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect(result).toBeInstanceOf(Error);
          expect((result as Error).message).toBe(
            'AMQP 1.0 transport is already initialized',
          );
        });
      });
    });

    describe('having a closed provider', () => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(async () => {
          const { provider }: ProviderSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          await provider.close();

          result = await captureError(async () =>
            provider.initialize(new Container(), ...routedThroughHandlers([])),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect(result).toBeInstanceOf(Error);
          expect((result as Error).message).toBe(
            'AMQP 1.0 transport is closed',
          );
        });
      });
    });

    describe('having an unreachable peer', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let sendResult: unknown;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          providerSetup.rheaContainer.connectionBehaviors.set(
            'primary',
            'fail',
          );

          result = await captureError(async () =>
            providerSetup.provider.initialize(
              new Container(),
              ...routedThroughHandlers([createOrderOnPrimary()]),
            ),
          );

          sendResult = await captureError(async () =>
            providerSetup.provider.send(new CreateOrder('order-1'), {
              address: 'orders.create',
              connectionIdentifier: 'primary',
            }),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should close the connection', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').close,
          ).toHaveBeenCalledExactlyOnceWith();
        });

        it('should only disable reconnection', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').set_reconnect,
          ).toHaveBeenCalledExactlyOnceWith(false);
        });

        it('should throw an Error', () => {
          expect(result).toBeInstanceOf(Error);
          expect((result as Error).message).toBe(
            'Failed to open AMQP 1.0 connection "primary" (disconnected): connect ECONNREFUSED',
          );
        });

        it('should leave the provider closed', () => {
          expect((sendResult as Error).message).toBe(
            'AMQP 1.0 transport is closed',
          );
        });
      });
    });

    describe.each<[string, boolean | undefined, boolean | undefined, number]>([
      ['no listener flags', undefined, undefined, 0],
      ['listeners enabled globally', true, undefined, 1],
      [
        'listeners enabled globally and disabled on the connection',
        true,
        false,
        0,
      ],
      ['listeners enabled on the connection', undefined, true, 1],
    ])(
      'having %s',
      (
        _: string,
        globalListenersEnabled: boolean | undefined,
        connectionListenersEnabled: boolean | undefined,
        expectedReceivers: number,
      ) => {
        describe('when called', () => {
          let providerSetup: ProviderSetup;

          beforeAll(async () => {
            providerSetup = buildProvider({
              connections: [
                buildConnectionConfig('primary', {
                  ...(connectionListenersEnabled === undefined
                    ? {}
                    : { listenersEnabled: connectionListenersEnabled }),
                }),
              ],
              ...(globalListenersEnabled === undefined
                ? {}
                : { listenersEnabled: globalListenersEnabled }),
            });

            await providerSetup.provider.initialize(
              new Container(),
              ...routedThroughHandlers([createOrderOnPrimary()]),
            );
          });

          afterAll(async () => {
            await providerSetup.provider.close();

            vitest.clearAllMocks();
          });

          it(`should open ${expectedReceivers.toString()} receivers`, () => {
            expect(
              providerSetup.rheaContainer.getConnection('primary')
                .open_receiver,
            ).toHaveBeenCalledTimes(expectedReceivers);
          });
        });
      },
    );

    describe('having listeners and several commands sharing an address', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [
              buildConnectionConfig('primary', {
                listenersEnabled: true,
                receiverOptions: {
                  creditWindow: 5,
                  source: { durable: 'configuration' },
                },
              }),
            ],
          });

          await providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([
              createOrderOnPrimary({ address: 'orders.shared' }),
              buildHandlerConfig({
                address: 'orders.shared',
                connectionIdentifier: 'primary',
                handler: CancelOrderHandler,
                messageType: CancelOrder,
              }),
            ]),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should open a single receiver with the merged receiver options and manual credit', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').open_receiver,
          ).toHaveBeenCalledExactlyOnceWith({
            autoaccept: false,
            autosettle: true,
            credit_window: 0,
            source: {
              address: 'orders.shared',
              durable: 1,
            },
          });
        });

        it('should grant the configured credit window once attached', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').receivers[0]
              ?.add_credit,
          ).toHaveBeenCalledExactlyOnceWith(5);
        });
      });
    });

    describe('having listeners without credit window', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [
              buildConnectionConfig('primary', { listenersEnabled: true }),
            ],
          });

          await providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([createOrderOnPrimary()]),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should grant the default credit window once attached', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').receivers[0]
              ?.add_credit,
          ).toHaveBeenCalledExactlyOnceWith(100);
        });
      });
    });

    describe('having listeners and a peer refusing the address', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [
              buildConnectionConfig('primary', { listenersEnabled: true }),
            ],
          });

          providerSetup.rheaContainer.linkBehaviors.set(
            'orders.create',
            'refuse',
          );

          result = await captureError(async () =>
            providerSetup.provider.initialize(
              new Container(),
              ...routedThroughHandlers([createOrderOnPrimary()]),
            ),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should close the receiver and the connection', () => {
          const connection: ReturnType<FakeRheaContainer['getConnection']> =
            providerSetup.rheaContainer.getConnection('primary');

          expect(connection.receivers[0]?.close).toHaveBeenCalledTimes(1);
          expect(connection.close).toHaveBeenCalledTimes(1);
        });

        it('should throw an Error', () => {
          expect(result).toBeInstanceOf(Error);
          expect((result as Error).message).toBe(
            'Failed to open AMQP 1.0 receiver for address "orders.create" on connection "primary" (receiver_error): amqp:not-found - Address "orders.create" is refused',
          );
        });
      });
    });

    describe('having listeners and close() called once the last receiver attaches', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let sendResult: unknown;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [
              buildConnectionConfig('primary', { listenersEnabled: true }),
            ],
          });

          let closePromise: Promise<void> | undefined;

          providerSetup.rheaContainer.onLinkAttached = (): void => {
            closePromise = providerSetup.provider.close();
          };

          result = await captureError(async () =>
            providerSetup.provider.initialize(
              new Container(),
              ...routedThroughHandlers([createOrderOnPrimary()]),
            ),
          );

          await closePromise;

          sendResult = await captureError(async () =>
            providerSetup.provider.send(new CreateOrder('order-1'), {
              address: 'orders.create',
              connectionIdentifier: 'primary',
            }),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect(result).toStrictEqual(
            new Error('AMQP 1.0 transport is closed'),
          );
        });

        it('should leave the provider closed', () => {
          expect(sendResult).toStrictEqual(
            buildSendErrorFixture('AMQP 1.0 transport is closed', {
              attempts: 0,
              reason: 'closed',
            }),
          );
        });
      });
    });

    describe('having an initialized provider with an open connection', () => {
      let loggerMock: Mocked<Logger>;
      let providerSetup: ProviderSetup;

      beforeAll(async () => {
        loggerMock = buildLoggerMock();
        providerSetup = buildProvider({
          connections: [
            buildConnectionConfig('primary', { listenersEnabled: true }),
          ],
          logger: loggerMock,
        });

        await providerSetup.provider.initialize(
          new Container(),
          ...routedThroughHandlers([createOrderOnPrimary()]),
        );
      });

      afterAll(async () => {
        await providerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when the connection emits connection_error and disconnected events', () => {
        beforeAll(() => {
          const connection: ReturnType<FakeRheaContainer['getConnection']> =
            providerSetup.rheaContainer.getConnection('primary');

          connection.error = {
            condition: 'amqp:connection:forced',
            description: 'Broker shutdown',
          };

          connection.emit('connection_error', { connection });
          connection.emit('disconnected', { connection, reconnecting: true });
        });

        afterAll(() => {
          loggerMock.error.mockClear();
          loggerMock.warn.mockClear();
        });

        it('should call logger.error()', () => {
          expect(loggerMock.error).toHaveBeenCalledExactlyOnceWith(
            'AMQP 1.0 connection "primary" failed: amqp:connection:forced - Broker shutdown',
          );
        });

        it('should call logger.warn()', () => {
          expect(loggerMock.warn).toHaveBeenCalledExactlyOnceWith(
            'AMQP 1.0 connection "primary" disconnected: amqp:connection:forced - Broker shutdown, reconnecting',
          );
        });
      });

      describe('when the peer detaches the receiver with an error', () => {
        beforeAll(() => {
          providerSetup.rheaContainer
            .getConnection('primary')
            .receivers[0]?.closeRemotely({
              condition: 'amqp:resource-deleted',
              description: 'Queue deleted',
            });
        });

        afterAll(() => {
          loggerMock.error.mockClear();
        });

        it('should call logger.error() once', () => {
          expect(loggerMock.error).toHaveBeenCalledExactlyOnceWith(
            'AMQP 1.0 receiver for address "orders.create" on connection "primary" was closed by the peer: amqp:resource-deleted - Queue deleted',
          );
        });
      });
    });

    describe('having listeners and a message received before initialization completes', () => {
      describe('when called', () => {
        let deliveryFixture: FakeRheaIncomingDelivery | undefined;
        let handlerMock: Mocked<Amqp1Dot0MessageHandler>;
        let deserializeCallsAfterInitialize: number;
        let providerSetup: ProviderSetup;

        beforeAll(async () => {
          handlerMock = buildHandlerMock();
          handlerMock.deserialize.mockReturnValueOnce(
            new CreateOrder('order-1'),
          );

          const container: Container = new Container();

          container.bind(CreateOrderHandler).toConstantValue(handlerMock);

          providerSetup = buildProvider({
            connections: [
              buildConnectionConfig('primary', { listenersEnabled: true }),
            ],
          });

          providerSetup.rheaContainer.onLinkAttached = (
            link: FakeRheaLink,
          ): void => {
            deliveryFixture = link.receive({ body: 'early' });
          };

          await providerSetup.provider.initialize(
            container,
            ...routedThroughHandlers([createOrderOnPrimary()]),
          );

          await flushMicrotasks();

          deserializeCallsAfterInitialize =
            handlerMock.deserialize.mock.calls.length;

          await deliveryFixture?.settled;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should not dispatch within the microtasks following initialize()', () => {
          expect(deserializeCallsAfterInitialize).toBe(0);
        });

        it('should dispatch the message afterwards', () => {
          expect(handlerMock.deserialize).toHaveBeenCalledExactlyOnceWith({
            body: { kind: 'value', value: 'early' },
          });
          expect(deliveryFixture?.accept).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe('having a receiver session that ends as the link attaches', () => {
      let providerSetup: ProviderSetup;
      let result: unknown;
      let sendResult: unknown;

      beforeAll(async () => {
        providerSetup = buildProvider({
          connections: [
            buildConnectionConfig('primary', { listenersEnabled: true }),
          ],
        });

        providerSetup.rheaContainer.onLinkAttached = (
          link: FakeRheaLink,
        ): void => {
          link.session.emit('session_close', {
            connection: link.connection,
            receiver: link,
          });
        };

        result = await captureError(async () =>
          providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([createOrderOnPrimary()]),
          ),
        );
        sendResult = await captureError(async () =>
          providerSetup.provider.send(new CreateOrder('order-1'), {
            address: 'orders.create',
            connectionIdentifier: 'primary',
          }),
        );
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should fail initialization and close the transport', () => {
        expect((result as Error).message).toBe(
          'Failed to open AMQP 1.0 receiver for address "orders.create" on connection "primary" (session ended)',
        );
        expect(sendResult).toStrictEqual(
          buildSendErrorFixture('AMQP 1.0 transport is closed', {
            attempts: 0,
            reason: 'closed',
          }),
        );
      });
    });

    describe('having a receiver that detaches as the link attaches', () => {
      let providerSetup: ProviderSetup;
      let result: unknown;
      let sendResult: unknown;

      beforeAll(async () => {
        providerSetup = buildProvider({
          connections: [
            buildConnectionConfig('primary', { listenersEnabled: true }),
          ],
        });

        providerSetup.rheaContainer.onLinkAttached = (
          link: FakeRheaLink,
        ): void => {
          link.closeRemotely();
        };

        result = await captureError(async () =>
          providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([createOrderOnPrimary()]),
          ),
        );
        sendResult = await captureError(async () =>
          providerSetup.provider.send(new CreateOrder('order-1'), {
            address: 'orders.create',
            connectionIdentifier: 'primary',
          }),
        );
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      it('should fail initialization and close the transport', () => {
        expect((result as Error).message).toBe(
          'Failed to open AMQP 1.0 receiver for address "orders.create" on connection "primary" (receiver_close)',
        );
        expect(sendResult).toStrictEqual(
          buildSendErrorFixture('AMQP 1.0 transport is closed', {
            attempts: 0,
            reason: 'closed',
          }),
        );
      });
    });
  });

  describe('.initialize (message dispatch)', () => {
    interface ListenerSetup extends ProviderSetup {
      readonly receiver: FakeRheaLink;
    }

    async function initializeListener(input: {
      configList: HandlerConfig[];
      container: Container;
      options?: Partial<Amqp1Dot0TransportProviderOptions>;
    }): Promise<ListenerSetup> {
      const providerSetup: ProviderSetup = buildProvider({
        connections: [buildConnectionConfig('primary')],
        listenersEnabled: true,
        ...input.options,
      });

      await providerSetup.provider.initialize(
        input.container,
        ...routedThroughHandlers(input.configList),
      );

      await flushImmediates();

      const receiver: FakeRheaLink | undefined =
        providerSetup.rheaContainer.getConnection('primary').receivers[0];

      if (receiver === undefined) {
        throw new Error('Expected a receiver');
      }

      return { ...providerSetup, receiver };
    }

    describe('having a single handler', () => {
      let handlerMock: Mocked<Amqp1Dot0MessageHandler>;
      let listenerSetup: ListenerSetup;

      beforeAll(async () => {
        handlerMock = buildHandlerMock();

        const container: Container = new Container();

        container.bind(CreateOrderHandler).toConstantValue(handlerMock);

        listenerSetup = await initializeListener({
          configList: [createOrderOnPrimary()],
          container,
        });
      });

      afterAll(async () => {
        await listenerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when a message is received, and the handler deserializes and handles it', () => {
        let commandFixture: CreateOrder;
        let delivery: FakeRheaIncomingDelivery;
        let messageFixture: Message;

        beforeAll(async () => {
          commandFixture = new CreateOrder('order-1');
          messageFixture = {
            application_properties: { tenant: 'acme' },
            body: 'order-1',
            subject: 'CreateOrder',
          };

          handlerMock.deserialize.mockReturnValueOnce(commandFixture);

          delivery = listenerSetup.receiver.receive(messageFixture);

          await delivery.settled;
        });

        afterAll(() => {
          handlerMock.deserialize.mockClear();
          handlerMock.handle.mockClear();
        });

        it('should call handler.deserialize() with the message', () => {
          expect(handlerMock.deserialize).toHaveBeenCalledExactlyOnceWith({
            applicationProperties: { tenant: 'acme' },
            body: { kind: 'value', value: 'order-1' },
            properties: { subject: 'CreateOrder' },
          });
        });

        it('should call handler.handle() with the command', () => {
          expect(handlerMock.handle).toHaveBeenCalledExactlyOnceWith(
            commandFixture,
          );
        });

        it('should accept the delivery', () => {
          expect(delivery.accept).toHaveBeenCalledExactlyOnceWith();
        });
      });

      describe('when a message is received, and the handler deserializes and handles it asynchronously', () => {
        let commandFixture: CreateOrder;
        let delivery: FakeRheaIncomingDelivery;

        beforeAll(async () => {
          commandFixture = new CreateOrder('order-2');

          handlerMock.deserialize.mockResolvedValueOnce(commandFixture);
          handlerMock.handle.mockResolvedValueOnce(undefined);

          delivery = listenerSetup.receiver.receive({ body: 'order-2' });

          await delivery.settled;
        });

        afterAll(() => {
          handlerMock.deserialize.mockClear();
          handlerMock.handle.mockClear();
        });

        it('should call handler.handle() with the awaited command', () => {
          expect(handlerMock.handle).toHaveBeenCalledExactlyOnceWith(
            commandFixture,
          );
        });

        it('should accept the delivery', () => {
          expect(delivery.accept).toHaveBeenCalledExactlyOnceWith();
        });
      });

      describe('when a message is received, and the handler skips it', () => {
        let delivery: FakeRheaIncomingDelivery;

        beforeAll(async () => {
          handlerMock.deserialize.mockReturnValueOnce(undefined);

          delivery = listenerSetup.receiver.receive({ body: 'unknown' });

          await delivery.settled;
        });

        afterAll(() => {
          handlerMock.deserialize.mockClear();
        });

        it('should not call handler.handle()', () => {
          expect(handlerMock.handle).not.toHaveBeenCalled();
        });

        it('should reject the delivery as not found', () => {
          expect(delivery.reject).toHaveBeenCalledExactlyOnceWith({
            condition: 'amqp:not-found',
            description:
              'No handler accepted the message received on address "orders.create"',
          });
        });
      });
    });

    describe('having a handler still processing a message', () => {
      let handlerMock: Mocked<Amqp1Dot0MessageHandler>;
      let listenerSetup: ListenerSetup;
      let releaseHandler: () => void;

      beforeAll(async () => {
        handlerMock = buildHandlerMock();

        const container: Container = new Container();

        container.bind(CreateOrderHandler).toConstantValue(handlerMock);

        listenerSetup = await initializeListener({
          configList: [createOrderOnPrimary()],
          container,
        });
      });

      afterAll(async () => {
        await listenerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when the receiver is attached again, and the message is settled afterwards', () => {
        let creditsOnAttach: unknown[][];
        let delivery: FakeRheaIncomingDelivery;

        beforeAll(async () => {
          handlerMock.deserialize.mockReturnValueOnce(
            new CreateOrder('order-1'),
          );
          handlerMock.handle.mockReturnValueOnce(
            new Promise<void>((resolve: () => void): void => {
              releaseHandler = resolve;
            }),
          );

          delivery = listenerSetup.receiver.receive({ body: 'order-1' });

          await waitUntil(
            (): boolean => handlerMock.handle.mock.calls.length === 1,
          );

          listenerSetup.receiver.add_credit.mockClear();
          listenerSetup.receiver.emit('receiver_open', {
            receiver: listenerSetup.receiver,
          });

          creditsOnAttach = [...listenerSetup.receiver.add_credit.mock.calls];

          listenerSetup.receiver.add_credit.mockClear();

          releaseHandler();

          await delivery.settled;
          await flushMicrotasks();
        });

        it('should grant the credit window minus the messages in flight on attach', () => {
          expect(creditsOnAttach).toStrictEqual([[99]]);
        });

        it('should return one credit once the message is settled', () => {
          expect(
            listenerSetup.receiver.add_credit,
          ).toHaveBeenCalledExactlyOnceWith(1);
        });
      });

      describe('when a message is settled while the receiver is detached', () => {
        beforeAll(async () => {
          handlerMock.deserialize.mockReturnValueOnce(
            new CreateOrder('order-2'),
          );
          listenerSetup.receiver.is_open.mockReturnValueOnce(false);
          listenerSetup.receiver.add_credit.mockClear();

          await listenerSetup.receiver.receive({ body: 'order-2' }).settled;
          await flushMicrotasks();
        });

        it('should not return credit', () => {
          expect(listenerSetup.receiver.add_credit).not.toHaveBeenCalled();
        });
      });
    });

    describe('having a provider being closed', () => {
      let handlerMock: Mocked<Amqp1Dot0MessageHandler>;
      let listenerSetup: ListenerSetup;

      beforeAll(async () => {
        handlerMock = buildHandlerMock();

        const container: Container = new Container();

        container.bind(CreateOrderHandler).toConstantValue(handlerMock);

        listenerSetup = await initializeListener({
          configList: [createOrderOnPrimary()],
          container,
        });
      });

      afterAll(() => {
        vitest.clearAllMocks();
      });

      describe('when a message is received, and the receiver is attached again', () => {
        let delivery: FakeRheaIncomingDelivery;

        beforeAll(async () => {
          const closePromise: Promise<void> = listenerSetup.provider.close();

          listenerSetup.receiver.add_credit.mockClear();

          delivery = listenerSetup.receiver.receive({ body: 'order-1' });

          listenerSetup.receiver.emit('receiver_open', {
            receiver: listenerSetup.receiver,
          });

          await closePromise;
          await flushImmediates();
        });

        it('should not call any handler', () => {
          expect(handlerMock.deserialize).not.toHaveBeenCalled();
          expect(handlerMock.handle).not.toHaveBeenCalled();
        });

        it('should leave the message unsettled', () => {
          expect(delivery.accept).not.toHaveBeenCalled();
          expect(delivery.modified).not.toHaveBeenCalled();
          expect(delivery.reject).not.toHaveBeenCalled();
          expect(delivery.release).not.toHaveBeenCalled();
        });

        it('should not grant credit', () => {
          expect(listenerSetup.receiver.add_credit).not.toHaveBeenCalled();
        });
      });
    });

    describe('having several command types sharing an address', () => {
      let cancelHandlerMock: Mocked<Amqp1Dot0MessageHandler>;
      let createHandlerMock: Mocked<Amqp1Dot0MessageHandler>;
      let listenerSetup: ListenerSetup;

      beforeAll(async () => {
        cancelHandlerMock = buildHandlerMock();
        createHandlerMock = buildHandlerMock();

        const container: Container = new Container();

        container.bind(CreateOrderHandler).toConstantValue(createHandlerMock);
        container.bind(CancelOrderHandler).toConstantValue(cancelHandlerMock);

        listenerSetup = await initializeListener({
          configList: [
            createOrderOnPrimary({ address: 'orders.shared' }),
            buildHandlerConfig({
              address: 'orders.shared',
              connectionIdentifier: 'primary',
              handler: CancelOrderHandler,
              messageType: CancelOrder,
            }),
          ],
          container,
        });
      });

      afterAll(async () => {
        await listenerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when a message is received, and only one handler accepts it', () => {
        let commandFixture: CancelOrder;
        let delivery: FakeRheaIncomingDelivery;
        let deserializeOrder: string[];

        beforeAll(async () => {
          commandFixture = new CancelOrder('order-1');

          deserializeOrder = [];

          createHandlerMock.deserialize.mockImplementationOnce(
            (): undefined => {
              deserializeOrder.push('create');

              return undefined;
            },
          );
          cancelHandlerMock.deserialize.mockImplementationOnce(
            (): CancelOrder => {
              deserializeOrder.push('cancel');

              return commandFixture;
            },
          );

          delivery = listenerSetup.receiver.receive({ body: 'cancel' });

          await delivery.settled;
        });

        it('should call every handler.deserialize() in declaration order', () => {
          expect(deserializeOrder).toStrictEqual(['create', 'cancel']);
        });

        it('should only call handle() on the accepting handler', () => {
          expect(createHandlerMock.handle).not.toHaveBeenCalled();
          expect(cancelHandlerMock.handle).toHaveBeenCalledExactlyOnceWith(
            commandFixture,
          );
        });

        it('should accept the delivery', () => {
          expect(delivery.accept).toHaveBeenCalledExactlyOnceWith();
        });
      });
    });

    describe('having the same handler declared twice on one address', () => {
      let handlerMock: Mocked<Amqp1Dot0MessageHandler>;
      let listenerSetup: ListenerSetup;

      beforeAll(async () => {
        handlerMock = buildHandlerMock();

        const container: Container = new Container();

        container.bind(CreateOrderHandler).toConstantValue(handlerMock);

        listenerSetup = await initializeListener({
          configList: [
            createOrderOnPrimary(),
            buildHandlerConfig({
              address: 'orders.create',
              connectionIdentifier: 'primary',
              handler: CreateOrderHandler,
              messageType: CancelOrder,
            }),
          ],
          container,
        });
      });

      afterAll(async () => {
        await listenerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when a message is received', () => {
        let delivery: FakeRheaIncomingDelivery;

        beforeAll(async () => {
          handlerMock.deserialize.mockReturnValue(new CreateOrder('order-1'));

          delivery = listenerSetup.receiver.receive({ body: 'order-1' });

          await delivery.settled;
        });

        it('should dispatch the message once per declaration', () => {
          expect(handlerMock.deserialize).toHaveBeenCalledTimes(2);
          expect(handlerMock.handle).toHaveBeenCalledTimes(2);
        });

        it('should accept the delivery', () => {
          expect(delivery.accept).toHaveBeenCalledExactlyOnceWith();
        });
      });
    });

    describe('having a handler declared with a service identifier', () => {
      let handlerMock: Mocked<Amqp1Dot0MessageHandler>;
      let listenerSetup: ListenerSetup;

      beforeAll(async () => {
        handlerMock = buildHandlerMock();

        const serviceIdentifierFixture: symbol = Symbol('CreateOrderHandler');
        const container: Container = new Container();

        container.bind(serviceIdentifierFixture).toConstantValue(handlerMock);

        listenerSetup = await initializeListener({
          configList: [
            createOrderOnPrimary({
              serviceIdentifier: serviceIdentifierFixture,
            }),
          ],
          container,
        });
      });

      afterAll(async () => {
        await listenerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when a message is received', () => {
        let delivery: FakeRheaIncomingDelivery;

        beforeAll(async () => {
          handlerMock.deserialize.mockReturnValueOnce(
            new CreateOrder('order-1'),
          );

          delivery = listenerSetup.receiver.receive({ body: 'order-1' });

          await delivery.settled;
        });

        it('should resolve the handler from the service identifier', () => {
          expect(handlerMock.handle).toHaveBeenCalledTimes(1);
          expect(delivery.accept).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe('having a handler without deserialize', () => {
      let loggerMock: Mocked<Logger>;
      let listenerSetup: ListenerSetup;

      beforeAll(async () => {
        loggerMock = buildLoggerMock();

        const container: Container = new Container();

        container
          .bind(CreateOrderHandler)
          .toConstantValue({ handle: vitest.fn() });

        listenerSetup = await initializeListener({
          configList: [createOrderOnPrimary()],
          container,
          options: { logger: loggerMock },
        });
      });

      afterAll(async () => {
        await listenerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when a message is received', () => {
        let delivery: FakeRheaIncomingDelivery;

        beforeAll(async () => {
          delivery = listenerSetup.receiver.receive({ body: 'order-1' });

          await delivery.settled;
        });

        it('should call logger.error()', () => {
          expect(loggerMock.error).toHaveBeenCalledExactlyOnceWith(
            'AMQP 1.0 handler failed for a message received on address "orders.create" (connection "primary"): Handler "CreateOrderHandler" must implement Amqp1Dot0MessageHandler (deserialize and handle) to receive AMQP 1.0 messages',
          );
        });

        it('should reject the delivery without the error details', () => {
          expect(delivery.reject).toHaveBeenCalledExactlyOnceWith({
            condition: 'amqp:internal-error',
            description: 'The handler failed to process the message',
          });
        });
      });
    });

    describe.each<
      [
        string,
        Amqp1Dot0TransportProviderOptions['handlerErrorOutcome'],
        keyof Pick<FakeRheaIncomingDelivery, 'modified' | 'reject' | 'release'>,
        unknown[],
      ]
    >([
      [
        'the default handler error outcome',
        undefined,
        'reject',
        [
          {
            condition: 'amqp:internal-error',
            description: 'The handler failed to process the message',
          },
        ],
      ],
      ['the release handler error outcome', 'release', 'release', []],
      [
        'the modified handler error outcome',
        'modified',
        'modified',
        [{ delivery_failed: true }],
      ],
    ])(
      'having %s',
      (
        _: string,
        handlerErrorOutcome: Amqp1Dot0TransportProviderOptions['handlerErrorOutcome'],
        expectedSettlement: 'modified' | 'reject' | 'release',
        expectedArgs: unknown[],
      ) => {
        let handlerMock: Mocked<Amqp1Dot0MessageHandler>;
        let listenerSetup: ListenerSetup;

        beforeAll(async () => {
          handlerMock = buildHandlerMock();

          const container: Container = new Container();

          container.bind(CreateOrderHandler).toConstantValue(handlerMock);

          listenerSetup = await initializeListener({
            configList: [createOrderOnPrimary()],
            container,
            options:
              handlerErrorOutcome === undefined ? {} : { handlerErrorOutcome },
          });
        });

        afterAll(async () => {
          await listenerSetup.provider.close();

          vitest.clearAllMocks();
        });

        describe('when a message is received, and handler.handle() throws', () => {
          let delivery: FakeRheaIncomingDelivery;

          beforeAll(async () => {
            handlerMock.deserialize.mockReturnValueOnce(
              new CreateOrder('order-1'),
            );
            handlerMock.handle.mockImplementationOnce((): never => {
              throw new Error('Inventory is unavailable');
            });

            delivery = listenerSetup.receiver.receive({ body: 'order-1' });

            await delivery.settled;
          });

          afterAll(() => {
            handlerMock.deserialize.mockClear();
            handlerMock.handle.mockClear();
          });

          it(`should ${expectedSettlement} the delivery`, () => {
            expect(
              delivery[expectedSettlement],
            ).toHaveBeenCalledExactlyOnceWith(...expectedArgs);
            expect(delivery.accept).not.toHaveBeenCalled();
          });
        });

        describe('when a message is received, and handler.deserialize() rejects', () => {
          let delivery: FakeRheaIncomingDelivery;

          beforeAll(async () => {
            handlerMock.deserialize.mockRejectedValueOnce(
              new Error('Inventory is unavailable'),
            );

            delivery = listenerSetup.receiver.receive({ body: 'order-1' });

            await delivery.settled;
          });

          afterAll(() => {
            handlerMock.deserialize.mockClear();
          });

          it('should not call handler.handle()', () => {
            expect(handlerMock.handle).not.toHaveBeenCalled();
          });

          it(`should ${expectedSettlement} the delivery`, () => {
            expect(
              delivery[expectedSettlement],
            ).toHaveBeenCalledExactlyOnceWith(...expectedArgs);
          });
        });
      },
    );

    describe('having a logger', () => {
      let handlerMock: Mocked<Amqp1Dot0MessageHandler>;
      let loggerMock: Mocked<Logger>;
      let listenerSetup: ListenerSetup;

      beforeAll(async () => {
        handlerMock = buildHandlerMock();
        loggerMock = buildLoggerMock();

        const container: Container = new Container();

        container.bind(CreateOrderHandler).toConstantValue(handlerMock);

        listenerSetup = await initializeListener({
          configList: [createOrderOnPrimary()],
          container,
          options: { logger: loggerMock },
        });
      });

      afterAll(async () => {
        await listenerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe('when a message is received, and every handler skips it', () => {
        beforeAll(async () => {
          handlerMock.deserialize.mockReturnValueOnce(undefined);

          await listenerSetup.receiver.receive({ body: 'unknown' }).settled;
        });

        afterAll(() => {
          loggerMock.error.mockClear();
        });

        it('should call logger.error()', () => {
          expect(loggerMock.error).toHaveBeenCalledExactlyOnceWith(
            'No handler accepted the message received on address "orders.create" (connection "primary")',
          );
        });
      });

      describe('when a message is received, and the settlement throws', () => {
        beforeAll(async () => {
          handlerMock.deserialize.mockReturnValueOnce(
            new CreateOrder('order-1'),
          );

          const delivery: FakeRheaIncomingDelivery =
            listenerSetup.receiver.receive({ body: 'order-1' });

          delivery.accept.mockImplementationOnce((): never => {
            throw new Error('Link detached');
          });

          await waitUntil(
            (): boolean => delivery.accept.mock.calls.length === 1,
          );
        });

        afterAll(() => {
          loggerMock.error.mockClear();
        });

        it('should call logger.error()', () => {
          expect(loggerMock.error).toHaveBeenCalledExactlyOnceWith(
            'Failed to settle an AMQP 1.0 message: Link detached',
          );
        });
      });
    });
  });

  describe('.send', () => {
    let commandFixture: CreateOrder;
    let paramsFixture: Amqp1Dot0TransportParams;

    beforeAll(() => {
      commandFixture = new CreateOrder('order-1');
      paramsFixture = {
        address: 'orders.create',
        connectionIdentifier: 'primary',
      };
    });

    async function initializeSender(
      options: Partial<Amqp1Dot0TransportProviderOptions> = {},
    ): Promise<ProviderSetup> {
      const providerSetup: ProviderSetup = buildProvider({
        connections: [buildConnectionConfig('primary')],
        ...options,
      });

      await providerSetup.provider.initialize(
        new Container(),
        ...routedThroughHandlers([createOrderOnPrimary()]),
      );

      return providerSetup;
    }

    async function waitForSentMessages(
      providerSetup: ProviderSetup,
      count: number,
    ): Promise<FakeRheaLink> {
      let sender: FakeRheaLink | undefined;

      await waitUntil((): boolean => {
        sender = providerSetup.rheaContainer
          .getConnection('primary')
          .senders.at(-1);

        return sender?.sent.length === count;
      });

      return sender as FakeRheaLink;
    }

    describe('having a non initialized provider', () => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(async () => {
          const { provider }: ProviderSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          result = await captureError(async () =>
            provider.send(commandFixture, paramsFixture),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect((result as Error).message).toBe(
            'AMQP 1.0 transport is not initialized',
          );
        });
      });
    });

    describe('having params with an unregistered connection', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = await initializeSender();

          result = await captureError(async () =>
            providerSetup.provider.send(commandFixture, {
              address: 'orders.create',
              connectionIdentifier: 'missing',
            }),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect((result as Error).message).toBe(
            'AMQP 1.0 connection "missing" is not registered',
          );
        });
      });
    });

    describe('having params with a connection that was not opened', () => {
      describe('when called', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            connections: [
              buildConnectionConfig('primary'),
              buildConnectionConfig('secondary'),
            ],
          });

          result = await captureError(async () =>
            providerSetup.provider.send(commandFixture, {
              address: 'orders.create',
              connectionIdentifier: 'secondary',
            }),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect((result as Error).message).toBe(
            'AMQP 1.0 connection "secondary" is not open',
          );
        });
      });
    });

    describe('having a provider serializer', () => {
      let messageFixture: Amqp1Dot0Message;
      let serializerMock: Mocked<Amqp1Dot0Serializer>;

      beforeAll(() => {
        messageFixture = buildValueMessage('order-1');
        serializerMock = buildSerializerMock();
      });

      describe('when called, and the peer accepts the message', () => {
        let providerSetup: ProviderSetup;
        let sender: FakeRheaLink;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            connections: [
              buildConnectionConfig('primary', {
                senderOptions: {
                  target: { durable: 'configuration' },
                },
              }),
            ],
            serializer: serializerMock,
          });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );

          sender = await waitForSentMessages(providerSetup, 1);

          sender.settle(
            sender.sent[0] as FakeRheaLink['sent'][number],
            'accepted',
          );

          result = await sendPromise;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should call serializer.serialize()', () => {
          expect(serializerMock.serialize).toHaveBeenCalledExactlyOnceWith(
            commandFixture,
          );
        });

        it('should open a sender', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').open_sender,
          ).toHaveBeenCalledExactlyOnceWith({
            autosettle: true,
            target: { address: 'orders.create', durable: 1 },
            treat_modified_as_released: false,
          });
        });

        it('should send the serialized message', () => {
          expect(sender.send).toHaveBeenCalledExactlyOnceWith({
            body: 'order-1',
          });
        });

        it('should return undefined', () => {
          expect(result).toBeUndefined();
        });
      });

      describe('when called, and the peer settles without an outcome', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );
          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.emit('settled', {
            delivery: (sender.sent[0] as FakeRheaLink['sent'][number]).delivery,
            sender,
          });

          result = await sendPromise;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should resolve the send as accepted', () => {
          expect(result).toBeUndefined();
        });
      });

      describe('when called, and the link default outcome is an AMQP null', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );
          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.source = { default_outcome: { value: null } };

          sender.emit('settled', {
            delivery: (sender.sent[0] as FakeRheaLink['sent'][number]).delivery,
            sender,
          });

          result = await sendPromise;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should resolve the send as accepted', () => {
          expect(result).toBeUndefined();
        });
      });

      describe('when called, and the link default outcome is rejected', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );
          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.source = { default_outcome: 'rejected' };

          sender.emit('settled', {
            delivery: (sender.sent[0] as FakeRheaLink['sent'][number]).delivery,
            sender,
          });

          result = await sendPromise.catch((error: unknown): unknown => error);
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should reject the send with the default outcome', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture(
              'AMQP 1.0 peer rejected the message sent to address "orders.create" on connection "primary"',
              { reason: 'rejected' },
            ),
          );
        });
      });

      describe('when called, and the default outcome is an encoded accepted', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );
          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.source = { default_outcome: { descriptor: { value: 0x24 } } };

          sender.emit('settled', {
            delivery: (sender.sent[0] as FakeRheaLink['sent'][number]).delivery,
            sender,
          });

          result = await sendPromise;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should resolve the send as accepted', () => {
          expect(result).toBeUndefined();
        });
      });

      describe('when called, and the default outcome is an encoded rejection', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );
          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.source = {
            default_outcome: { descriptor: { value: 'amqp:rejected:list' } },
          };

          sender.emit('settled', {
            delivery: (sender.sent[0] as FakeRheaLink['sent'][number]).delivery,
            sender,
          });

          result = await sendPromise.catch((error: unknown): unknown => error);
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should reject the send with the default outcome', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture(
              'AMQP 1.0 peer rejected the message sent to address "orders.create" on connection "primary"',
              { reason: 'rejected' },
            ),
          );
        });
      });

      describe('when called, and an encoded rejection has a null value', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );
          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.source = {
            default_outcome: {
              descriptor: { value: 'amqp:rejected:list' },
              value: null,
            },
          };

          sender.emit('settled', {
            delivery: (sender.sent[0] as FakeRheaLink['sent'][number]).delivery,
            sender,
          });

          result = await sendPromise.catch((error: unknown): unknown => error);
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should reject the send with the default outcome', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture(
              'AMQP 1.0 peer rejected the message sent to address "orders.create" on connection "primary"',
              { reason: 'rejected' },
            ),
          );
        });
      });

      describe('when called, and the peer reports a non-terminal outcome', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );
          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );
          const sent: FakeRheaLink['sent'][number] = sender
            .sent[0] as FakeRheaLink['sent'][number];

          sender.source = {
            default_outcome: { descriptor: { numeric: 0x25 } },
          };
          sent.delivery.remote_state = buildRemoteState('received');

          sender.emit('settled', { delivery: sent.delivery, sender });

          result = await sendPromise.catch((error: unknown): unknown => error);
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should reject the send with the default outcome', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture(
              'AMQP 1.0 peer rejected the message sent to address "orders.create" on connection "primary"',
              { reason: 'rejected' },
            ),
          );
        });
      });

      describe('when called twice', () => {
        let providerSetup: ProviderSetup;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValue(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          const sendPromises: Promise<void>[] = [
            providerSetup.provider.send(commandFixture, paramsFixture),
            providerSetup.provider.send(commandFixture, paramsFixture),
          ];

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            2,
          );

          for (const sentMessage of sender.sent) {
            sender.settle(sentMessage, 'accepted');
          }

          await Promise.all(sendPromises);
        });

        afterAll(async () => {
          serializerMock.serialize.mockReset();

          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should reuse the sender', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').open_sender,
          ).toHaveBeenCalledTimes(1);
        });
      });

      describe.each<[string, 'modified' | 'rejected' | 'released', string]>([
        [
          'rejects',
          'rejected',
          'AMQP 1.0 peer rejected the message sent to address "orders.create" on connection "primary": amqp:precondition-failed - Invalid order',
        ],
        [
          'releases',
          'released',
          'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary": amqp:precondition-failed - Invalid order',
        ],
        [
          'modifies',
          'modified',
          'AMQP 1.0 peer modified the message sent to address "orders.create" on connection "primary": amqp:precondition-failed - Invalid order',
        ],
      ])(
        'when called, and the peer %s the message',
        (
          _: string,
          outcome: 'modified' | 'rejected' | 'released',
          expectedMessage: string,
        ) => {
          let providerSetup: ProviderSetup;
          let result: unknown;

          beforeAll(async () => {
            serializerMock.serialize.mockReturnValueOnce(messageFixture);

            providerSetup = await initializeSender({
              serializer: serializerMock,
            });

            const sendResult: Promise<unknown> = captureError(async () =>
              providerSetup.provider.send(commandFixture, paramsFixture),
            );

            const sender: FakeRheaLink = await waitForSentMessages(
              providerSetup,
              1,
            );

            sender.settle(
              sender.sent[0] as FakeRheaLink['sent'][number],
              outcome,
              {
                condition: 'amqp:precondition-failed',
                description: 'Invalid order',
              },
            );

            result = await sendResult;
          });

          afterAll(async () => {
            await providerSetup.provider.close();

            vitest.clearAllMocks();
          });

          it('should throw an Error', () => {
            expect((result as Error).message).toBe(expectedMessage);
          });
        },
      );

      describe('when called, and the peer releases the message without error', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.settle(
            sender.sent[0] as FakeRheaLink['sent'][number],
            'released',
          );

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect((result as Error).message).toBe(
            'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary"',
          );
        });
      });

      describe('when called, and serializer.serialize() throws', () => {
        let errorFixture: Error;
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          errorFixture = new Error('Cannot serialize');

          serializerMock.serialize.mockImplementationOnce((): never => {
            throw errorFixture;
          });

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          result = await captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should not open a sender', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').open_sender,
          ).not.toHaveBeenCalled();
        });

        it('should throw the serializer error', () => {
          expect(result).toBe(errorFixture);
        });
      });

      describe('when called, and the connection is lost before settlement', () => {
        let loggerMock: Mocked<Logger>;
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          loggerMock = buildLoggerMock();

          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            logger: loggerMock,
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          await waitForSentMessages(providerSetup, 1);

          const connection: ReturnType<FakeRheaContainer['getConnection']> =
            providerSetup.rheaContainer.getConnection('primary');

          connection.emit('disconnected', { connection, reconnecting: true });

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should call logger.warn()', () => {
          expect(loggerMock.warn).toHaveBeenCalledExactlyOnceWith(
            'AMQP 1.0 connection "primary" disconnected, reconnecting',
          );
        });

        it('should throw an Error', () => {
          expect((result as Error).message).toBe(
            'AMQP 1.0 connection "primary" was lost before the message was settled',
          );
        });
      });

      describe('when called, and the sender is closed before settlement', () => {
        let closedDelivery: FakeRheaLink['sent'][number]['delivery'];
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValue(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          closedDelivery = (sender.sent[0] as FakeRheaLink['sent'][number])
            .delivery;

          sender.closeRemotely({
            condition: 'amqp:resource-deleted',
            description: 'Queue deleted',
          });

          result = await sendResult;

          const nextSendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );

          const nextSender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          nextSender.settle(
            nextSender.sent[0] as FakeRheaLink['sent'][number],
            'accepted',
          );

          await nextSendPromise;
        });

        afterAll(async () => {
          serializerMock.serialize.mockReset();

          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect((result as Error).message).toBe(
            'AMQP 1.0 sender for address "orders.create" on connection "primary" was closed before the message was settled: amqp:resource-deleted - Queue deleted',
          );
        });

        it('should retire the unsettled delivery', () => {
          expect(closedDelivery.settled).toBe(true);
          expect(closedDelivery.remote_settled).toBe(true);
        });

        it('should open a new sender for the next message', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').open_sender,
          ).toHaveBeenCalledTimes(2);
        });
      });

      describe('when called, and the peer refuses the sender', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let nextResult: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValue(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          providerSetup.rheaContainer.linkBehaviors.set(
            'orders.create',
            'refuse',
          );

          result = await captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          nextResult = await captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );
        });

        afterAll(async () => {
          serializerMock.serialize.mockReset();

          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should close the refused sender', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').senders[0]
              ?.close,
          ).toHaveBeenCalledTimes(1);
        });

        it('should throw an Error', () => {
          expect((result as Error).message).toBe(
            'AMQP 1.0 sender for address "orders.create" on connection "primary" was closed before the message was settled: amqp:not-found - Address "orders.create" is refused',
          );
        });

        it('should open a new sender for the next message', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').open_sender,
          ).toHaveBeenCalledTimes(2);
          expect((nextResult as Error).message).toBe(
            'AMQP 1.0 sender for address "orders.create" on connection "primary" was closed before the message was settled: amqp:not-found - Address "orders.create" is refused',
          );
        });
      });

      describe('when called, and the sender is closed while waiting for credit', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          let sender: FakeRheaLink | undefined;

          providerSetup.rheaContainer.onLinkAttached = (
            link: FakeRheaLink,
          ): void => {
            link.sendable.mockReturnValue(false);
            sender = link;
          };

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          await waitUntil((): boolean => sender !== undefined);
          await flushImmediates();

          sender?.closeRemotely();

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect((result as Error).message).toBe(
            'AMQP 1.0 sender for address "orders.create" on connection "primary" was closed before the message was settled',
          );
        });
      });

      describe('when called, and the sender session ends while waiting for credit', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValue(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          let sender: FakeRheaLink | undefined;

          providerSetup.rheaContainer.onLinkAttached = (
            link: FakeRheaLink,
          ): void => {
            link.sendable.mockReturnValue(false);
            sender = link;
            providerSetup.rheaContainer.onLinkAttached = undefined;
          };

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          await waitUntil((): boolean => sender !== undefined);
          await flushImmediates();

          const attachedSender: FakeRheaLink = sender as FakeRheaLink;

          attachedSender.session.emit('session_close', {
            connection: attachedSender.connection,
            sender: attachedSender,
          });

          result = await sendResult;

          const nextSendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );
          const nextSender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          nextSender.settle(
            nextSender.sent[0] as FakeRheaLink['sent'][number],
            'accepted',
          );

          await nextSendPromise;
        });

        afterAll(async () => {
          serializerMock.serialize.mockReset();

          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect((result as Error).message).toBe(
            'AMQP 1.0 sender for address "orders.create" on connection "primary" was closed before the message was settled',
          );
        });

        it('should open a new sender for the next message', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').open_sender,
          ).toHaveBeenCalledTimes(2);
        });
      });

      describe('when called, and the sender has no credit yet', () => {
        let providerSetup: ProviderSetup;
        let sentBeforeCredit: number;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          let sender: FakeRheaLink | undefined;

          providerSetup.rheaContainer.onLinkAttached = (
            link: FakeRheaLink,
          ): void => {
            link.sendable.mockReturnValue(false);
            sender = link;
          };

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );

          await waitUntil((): boolean => sender !== undefined);

          const attachedSender: FakeRheaLink = sender as FakeRheaLink;

          await flushImmediates();

          sentBeforeCredit = attachedSender.sent.length;

          attachedSender.sendable.mockReturnValue(true);
          attachedSender.emit('sendable', { sender: attachedSender });

          await waitUntil((): boolean => attachedSender.sent.length === 1);

          attachedSender.settle(
            attachedSender.sent[0] as FakeRheaLink['sent'][number],
            'accepted',
          );

          await sendPromise;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should wait for credit before sending', () => {
          expect(sentBeforeCredit).toBe(0);
        });
      });
    });

    describe('having a connection that goes down', () => {
      let messageFixture: Amqp1Dot0Message;
      let serializerMock: Mocked<Amqp1Dot0Serializer>;

      beforeAll(() => {
        messageFixture = buildValueMessage('order-1');
        serializerMock = buildSerializerMock();

        serializerMock.serialize.mockReturnValue(messageFixture);
      });

      afterAll(() => {
        serializerMock.serialize.mockReset();
      });

      describe.each<[string, (connection: FakeRheaConnection) => void, string]>(
        [
          [
            'the connection is lost without reconnection',
            (connection: FakeRheaConnection): void => {
              connection.disconnect(false);
            },
            'AMQP 1.0 connection "primary" is down and will not reconnect',
          ],
          [
            'the peer closes the connection with a fatal error',
            (connection: FakeRheaConnection): void => {
              connection.closeRemotely({
                condition: 'amqp:unauthorized-access',
                description: 'Credentials revoked',
              });
            },
            'AMQP 1.0 connection "primary" is down and will not reconnect: amqp:unauthorized-access - Credentials revoked',
          ],
          [
            'the peer closes the connection without error',
            (connection: FakeRheaConnection): void => {
              connection.closeRemotely();
            },
            'AMQP 1.0 connection "primary" is down and will not reconnect',
          ],
          [
            'the peer closes the connection with a non fatal error and reconnection is disabled',
            (connection: FakeRheaConnection): void => {
              connection.options.reconnect = false;
              connection.closeRemotely({
                condition: 'amqp:connection:forced',
                description: 'Broker restart',
              });
            },
            'AMQP 1.0 connection "primary" is down and will not reconnect: amqp:connection:forced - Broker restart',
          ],
        ],
      )(
        'when called, and %s while the sender waits for credit',
        (
          _: string,
          goDown: (connection: FakeRheaConnection) => void,
          expectedMessage: string,
        ) => {
          let loggerMock: Mocked<Logger>;
          let providerSetup: ProviderSetup;
          let result: unknown;
          let nextResult: unknown;

          beforeAll(async () => {
            loggerMock = buildLoggerMock();

            providerSetup = await initializeSender({
              logger: loggerMock,
              serializer: serializerMock,
            });

            let sender: FakeRheaLink | undefined;

            providerSetup.rheaContainer.onLinkAttached = (
              link: FakeRheaLink,
            ): void => {
              link.sendable.mockReturnValue(false);
              sender = link;
            };

            const sendResult: Promise<unknown> = captureError(async () =>
              providerSetup.provider.send(commandFixture, paramsFixture),
            );

            await waitUntil((): boolean => sender !== undefined);
            await flushImmediates();

            goDown(providerSetup.rheaContainer.getConnection('primary'));

            result = await sendResult;
            nextResult = await captureError(async () =>
              providerSetup.provider.send(commandFixture, paramsFixture),
            );
          });

          afterAll(async () => {
            await providerSetup.provider.close();

            vitest.clearAllMocks();
          });

          it('should call logger.error()', () => {
            expect(loggerMock.error).toHaveBeenCalledWith(expectedMessage);
          });

          it('should throw an Error', () => {
            expect(result).toStrictEqual(
              buildSendErrorFixture(expectedMessage, {
                reason: 'disconnected',
              }),
            );
          });

          it('should reject later sends without opening a sender', () => {
            expect(nextResult).toStrictEqual(
              buildSendErrorFixture(expectedMessage, {
                reason: 'disconnected',
              }),
            );
            expect(
              providerSetup.rheaContainer.getConnection('primary').open_sender,
            ).toHaveBeenCalledTimes(1);
          });
        },
      );

      describe('when called, and the connection is lost without reconnection before the sender attaches', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            serializer: serializerMock,
          });

          providerSetup.rheaContainer.linkBehaviors.set(
            'orders.create',
            'pending',
          );

          const connection: FakeRheaConnection =
            providerSetup.rheaContainer.getConnection('primary');

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          await waitUntil(
            (): boolean => connection.open_sender.mock.calls.length === 1,
          );

          connection.disconnect(false);

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture(
              'AMQP 1.0 connection "primary" is down and will not reconnect',
              { reason: 'disconnected' },
            ),
          );
        });
      });

      describe('when called after the peer closed the connection with a non fatal error', () => {
        let loggerMock: Mocked<Logger>;
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          loggerMock = buildLoggerMock();

          providerSetup = await initializeSender({
            logger: loggerMock,
            serializer: serializerMock,
          });

          providerSetup.rheaContainer.getConnection('primary').closeRemotely({
            condition: 'amqp:connection:forced',
            description: 'Broker restart',
          });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.settle(
            sender.sent[0] as FakeRheaLink['sent'][number],
            'accepted',
          );

          result = await sendPromise;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should only log the connection failure', () => {
          expect(loggerMock.error).toHaveBeenCalledExactlyOnceWith(
            'AMQP 1.0 connection "primary" failed: amqp:connection:forced - Broker restart',
          );
        });

        it('should send the message', () => {
          expect(result).toBeUndefined();
        });
      });

      describe('when called while the connection is reconnecting', () => {
        let connection: ReturnType<FakeRheaContainer['getConnection']>;
        let openedWhileReconnecting: boolean;
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          serializerMock.serialize.mockReturnValueOnce(messageFixture);

          providerSetup = await initializeSender({
            serializer: serializerMock,
          });
          connection = providerSetup.rheaContainer.getConnection('primary');
          connection.is_open.mockReturnValue(false);
          connection.emit('disconnected', { connection, reconnecting: true });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );

          await flushImmediates();
          openedWhileReconnecting =
            connection.open_sender.mock.calls.length > 0;

          connection.is_open.mockReturnValue(true);
          connection.emit('connection_open', { connection });

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.settle(
            sender.sent[0] as FakeRheaLink['sent'][number],
            'accepted',
          );

          result = await sendPromise;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should send once the connection is open again', () => {
          expect(openedWhileReconnecting).toBe(false);
          expect(result).toBeUndefined();
          expect(connection.open_sender).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe('having a send timeout', () => {
      let messageFixture: Amqp1Dot0Message;
      let serializerMock: Mocked<Amqp1Dot0Serializer>;

      beforeAll(() => {
        messageFixture = buildValueMessage('order-1');
        serializerMock = buildSerializerMock();

        serializerMock.serialize.mockReturnValue(messageFixture);
      });

      afterAll(() => {
        serializerMock.serialize.mockReset();
      });

      describe('when called, and the sender never gets credit', () => {
        let attachedSender: FakeRheaLink | undefined;
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendTimeout: 20,
            serializer: serializerMock,
          });

          providerSetup.rheaContainer.onLinkAttached = (
            link: FakeRheaLink,
          ): void => {
            attachedSender = link;
            link.sendable.mockReturnValue(false);
          };

          result = await captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture(
              'AMQP 1.0 send to address "orders.create" on connection "primary" timed out after 20ms',
              { reason: 'timeout' },
            ),
          );
          expect(attachedSender?.send).not.toHaveBeenCalled();
        });
      });

      describe('when called, and the peer settles the message after the timeout', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendTimeout: 20,
            serializer: serializerMock,
          });

          result = await captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.settle(
            sender.sent[0] as FakeRheaLink['sent'][number],
            'rejected',
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Error', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture(
              'AMQP 1.0 send to address "orders.create" on connection "primary" timed out after 20ms',
              { inDoubt: true, reason: 'timeout' },
            ),
          );
        });
      });

      describe('when called, and the peer accepts the message in time', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendTimeout: 1000,
            serializer: serializerMock,
          });

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.settle(
            sender.sent[0] as FakeRheaLink['sent'][number],
            'accepted',
          );

          result = await sendPromise;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should return undefined', () => {
          expect(result).toBeUndefined();
        });
      });
    });

    describe('having a send retry policy', () => {
      let messageFixture: Amqp1Dot0Message;
      let serializerMock: Mocked<Amqp1Dot0Serializer>;

      beforeAll(() => {
        messageFixture = buildValueMessage('order');
        serializerMock = buildSerializerMock();
        serializerMock.serialize.mockReturnValue(messageFixture);
      });

      function sentAt(
        sender: FakeRheaLink,
        index: number,
      ): FakeRheaSentMessage {
        return sender.sent[index] as FakeRheaSentMessage;
      }

      describe('when called, and the peer releases the message once', () => {
        let onSendFailureMock: Mock<(failure: Amqp1Dot0SendFailure) => void>;
        let providerSetup: ProviderSetup;
        let result: unknown;
        let sender: FakeRheaLink;

        beforeAll(async () => {
          onSendFailureMock = vitest.fn();

          providerSetup = await initializeSender({
            onSendFailure: onSendFailureMock,
            sendRetry: { backoff: (): number => 0 },
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          sender = await waitForSentMessages(providerSetup, 1);
          sender.settle(sentAt(sender, 0), 'released');

          await waitForSentMessages(providerSetup, 2);
          sender.settle(sentAt(sender, 1), 'accepted');

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should send the same message again', () => {
          expect(serializerMock.serialize).toHaveBeenCalledTimes(1);
          expect(sentAt(sender, 1).message).toBe(sentAt(sender, 0).message);
        });

        it('should resolve', () => {
          expect(result).toBeUndefined();
        });

        it('should not call onSendFailure()', () => {
          expect(onSendFailureMock).not.toHaveBeenCalled();
        });
      });

      describe('when called, and the params change before the retry', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let sender: FakeRheaLink;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendRetry: { backoff: (): number => 0 },
            serializer: serializerMock,
          });

          const params: { address: string; connectionIdentifier: string } = {
            address: 'orders.create',
            connectionIdentifier: 'primary',
          };

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, params),
          );

          sender = await waitForSentMessages(providerSetup, 1);

          params.address = 'orders.cancel';

          sender.settle(sentAt(sender, 0), 'released');

          await waitForSentMessages(providerSetup, 2);
          sender.settle(sentAt(sender, 1), 'accepted');

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should retry on the original address', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').senders,
          ).toStrictEqual([sender]);
        });

        it('should resolve', () => {
          expect(result).toBeUndefined();
        });
      });

      describe.each<
        [string, (sender: FakeRheaLink) => void, Amqp1Dot0SendError]
      >([
        [
          'rejects',
          (sender: FakeRheaLink): void => {
            sender.settle(sender.sent[0] as FakeRheaSentMessage, 'rejected');
          },
          buildSendErrorFixture(
            'AMQP 1.0 peer rejected the message sent to address "orders.create" on connection "primary"',
            { reason: 'rejected' },
          ),
        ],
        [
          'modifies as undeliverable here',
          (sender: FakeRheaLink): void => {
            sender.settle(
              sender.sent[0] as FakeRheaSentMessage,
              'modified',
              undefined,
              { undeliverable_here: true },
            );
          },
          buildSendErrorFixture(
            'AMQP 1.0 peer modified the message sent to address "orders.create" on connection "primary"',
            { reason: 'undeliverable' },
          ),
        ],
        [
          'drops the connection before settling',
          (sender: FakeRheaLink): void => {
            sender.connection.disconnect(true);
          },
          buildSendErrorFixture(
            'AMQP 1.0 connection "primary" was lost before the message was settled',
            { inDoubt: true, reason: 'disconnected' },
          ),
        ],
      ])(
        'when called, and the peer %s',
        (
          _: string,
          fail: (sender: FakeRheaLink) => void,
          expectedError: Amqp1Dot0SendError,
        ) => {
          let onSendFailureMock: Mock<(failure: Amqp1Dot0SendFailure) => void>;
          let providerSetup: ProviderSetup;
          let result: unknown;
          let sender: FakeRheaLink;

          beforeAll(async () => {
            onSendFailureMock = vitest.fn();

            providerSetup = await initializeSender({
              onSendFailure: onSendFailureMock,
              sendRetry: { backoff: (): number => 0 },
              serializer: serializerMock,
            });

            const sendResult: Promise<unknown> = captureError(async () =>
              providerSetup.provider.send(commandFixture, paramsFixture),
            );

            sender = await waitForSentMessages(providerSetup, 1);
            fail(sender);

            result = await sendResult;
          });

          afterAll(async () => {
            await providerSetup.provider.close();

            vitest.clearAllMocks();
          });

          it('should not send the message again', () => {
            expect(sender.sent).toHaveLength(1);
          });

          it('should call onSendFailure()', () => {
            expect(onSendFailureMock).toHaveBeenCalledExactlyOnceWith({
              error: result,
              message: commandFixture,
            });
          });

          it('should throw an Amqp1Dot0SendError', () => {
            expect(result).toStrictEqual(expectedError);
          });
        },
      );

      describe.each<['modified' | 'released']>([['modified'], ['released']])(
        'when called, and the peer settles the message as %s once with the default policy',
        (outcome: 'modified' | 'released') => {
          let providerSetup: ProviderSetup;
          let result: unknown;
          let sender: FakeRheaLink;

          beforeAll(async () => {
            providerSetup = await initializeSender({
              sendRetry: {},
              serializer: serializerMock,
            });

            const sendResult: Promise<unknown> = captureError(async () =>
              providerSetup.provider.send(commandFixture, paramsFixture),
            );

            sender = await waitForSentMessages(providerSetup, 1);
            sender.settle(sentAt(sender, 0), outcome);

            await waitForSentMessages(providerSetup, 2);
            sender.settle(sentAt(sender, 1), 'accepted');

            result = await sendResult;
          });

          afterAll(async () => {
            await providerSetup.provider.close();

            vitest.clearAllMocks();
          });

          it('should send the message twice', () => {
            expect(sender.sent).toHaveLength(2);
          });

          it('should resolve', () => {
            expect(result).toBeUndefined();
          });
        },
      );

      describe('when called, and the peer releases the message on every attempt', () => {
        let backoffMock: Mock<(attempt: number) => number>;
        let onSendFailureMock: Mock<(failure: Amqp1Dot0SendFailure) => void>;
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          backoffMock = vitest.fn().mockReturnValue(0);
          onSendFailureMock = vitest.fn();

          providerSetup = await initializeSender({
            onSendFailure: onSendFailureMock,
            sendRetry: { backoff: backoffMock, maxAttempts: 3 },
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          for (let index: number = 0; index < 3; ++index) {
            const sender: FakeRheaLink = await waitForSentMessages(
              providerSetup,
              index + 1,
            );

            sender.settle(sentAt(sender, index), 'released');
          }

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should call backoff() before every retry', () => {
          expect(backoffMock).toHaveBeenCalledTimes(2);
          expect(backoffMock).toHaveBeenNthCalledWith(1, 1);
          expect(backoffMock).toHaveBeenNthCalledWith(2, 2);
        });

        it('should call onSendFailure() once', () => {
          expect(onSendFailureMock).toHaveBeenCalledExactlyOnceWith({
            error: result,
            message: commandFixture,
          });
        });

        it('should throw an Amqp1Dot0SendError', () => {
          expect(result).toStrictEqual(
            new Amqp1Dot0SendError(
              'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary" (gave up after 3 attempts)',
              {
                attempts: 3,
                cause: new Error(
                  'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary"',
                ),
                inDoubt: false,
                params: paramsFixture,
                reason: 'released',
              },
            ),
          );
        });
      });

      describe('when called, and the send times out after the message was sent', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let sender: FakeRheaLink;
        let shouldRetryMock: Mock<(error: Amqp1Dot0SendError) => boolean>;

        beforeAll(async () => {
          shouldRetryMock = vitest
            .fn<(error: Amqp1Dot0SendError) => boolean>()
            .mockReturnValueOnce(true)
            .mockReturnValue(false);

          providerSetup = await initializeSender({
            sendRetry: {
              backoff: (): number => 0,
              shouldRetry: shouldRetryMock,
            },
            sendTimeout: 20,
            serializer: serializerMock,
          });

          result = await captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          sender = await waitForSentMessages(providerSetup, 2);
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should call shouldRetry() with an in doubt error', () => {
          expect(shouldRetryMock).toHaveBeenCalledTimes(2);
          expect(shouldRetryMock).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({
              attempts: 1,
              inDoubt: true,
              reason: 'timeout',
            }),
          );
        });

        it('should send the message twice', () => {
          expect(sender.sent).toHaveLength(2);
        });

        it('should throw an Amqp1Dot0SendError', () => {
          expect(result).toStrictEqual(
            new Amqp1Dot0SendError(
              'AMQP 1.0 send to address "orders.create" on connection "primary" timed out after 20ms (gave up after 2 attempts)',
              {
                attempts: 2,
                cause: new Error(
                  'AMQP 1.0 send to address "orders.create" on connection "primary" timed out after 20ms',
                ),
                inDoubt: true,
                params: paramsFixture,
                reason: 'timeout',
              },
            ),
          );
        });
      });

      describe('when called, and the send times out with the default policy', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let sender: FakeRheaLink;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendRetry: { backoff: (): number => 0 },
            sendTimeout: 20,
            serializer: serializerMock,
          });

          result = await captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          sender = await waitForSentMessages(providerSetup, 1);
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should not send the message again', () => {
          expect(sender.sent).toHaveLength(1);
        });

        it('should throw an in doubt Amqp1Dot0SendError', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture(
              'AMQP 1.0 send to address "orders.create" on connection "primary" timed out after 20ms',
              { inDoubt: true, reason: 'timeout' },
            ),
          );
        });
      });

      describe('when called, and the sender never gets credit with the default policy', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let senders: FakeRheaLink[];

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendRetry: { backoff: (): number => 0, maxAttempts: 2 },
            sendTimeout: 20,
            serializer: serializerMock,
          });

          senders = [];

          providerSetup.rheaContainer.onLinkAttached = (
            link: FakeRheaLink,
          ): void => {
            link.sendable.mockReturnValue(false);
            senders.push(link);
          };

          result = await captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should not send the message', () => {
          expect(senders[0]?.send).not.toHaveBeenCalled();
        });

        it('should throw an Amqp1Dot0SendError after retrying', () => {
          expect(result).toStrictEqual(
            new Amqp1Dot0SendError(
              'AMQP 1.0 send to address "orders.create" on connection "primary" timed out after 20ms (gave up after 2 attempts)',
              {
                attempts: 2,
                cause: new Error(
                  'AMQP 1.0 send to address "orders.create" on connection "primary" timed out after 20ms',
                ),
                inDoubt: false,
                params: paramsFixture,
                reason: 'timeout',
              },
            ),
          );
        });
      });

      describe('when called, and the retry timer fires past maxElapsedTime', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let sender: FakeRheaLink;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendRetry: { backoff: (): number => 10, maxElapsedTime: 500 },
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          sender = await waitForSentMessages(providerSetup, 1);
          sender.settle(sentAt(sender, 0), 'released');
          await flushMicrotasks();

          blockEventLoop(600);

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should not start another attempt', () => {
          expect(sender.sent).toHaveLength(1);
        });

        it('should throw an Amqp1Dot0SendError', () => {
          expect((result as Amqp1Dot0SendError).message).toBe(
            'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary" (gave up after 1 attempt: the retry time budget is exhausted)',
          );
        });
      });

      describe('when called, and an in doubt attempt is followed by a rejection', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendRetry: {
              backoff: (): number => 0,
              shouldRetry: (error: Amqp1Dot0SendError): boolean =>
                error.reason === 'timeout',
            },
            sendTimeout: 200,
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            2,
          );

          sender.settle(sentAt(sender, 1), 'rejected');

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should keep the send in doubt', () => {
          expect(result).toStrictEqual(
            new Amqp1Dot0SendError(
              'AMQP 1.0 peer rejected the message sent to address "orders.create" on connection "primary" (gave up after 2 attempts)',
              {
                attempts: 2,
                cause: new Error(
                  'AMQP 1.0 peer rejected the message sent to address "orders.create" on connection "primary"',
                ),
                inDoubt: true,
                params: paramsFixture,
                reason: 'rejected',
              },
            ),
          );
        });
      });

      describe('when called, and the next retry would exceed maxElapsedTime', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendRetry: { backoff: (): number => 1000, maxElapsedTime: 100 },
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.settle(sentAt(sender, 0), 'released');

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should throw an Amqp1Dot0SendError', () => {
          expect((result as Amqp1Dot0SendError).message).toBe(
            'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary" (gave up after 1 attempt: the retry time budget is exhausted)',
          );
        });
      });

      describe('when called twice, and maxPendingRetries is reached', () => {
        let onSendFailureMock: Mock<(failure: Amqp1Dot0SendFailure) => void>;
        let providerSetup: ProviderSetup;
        let firstResult: unknown;
        let secondResult: unknown;

        beforeAll(async () => {
          onSendFailureMock = vitest.fn();

          providerSetup = await initializeSender({
            onSendFailure: onSendFailureMock,
            sendRetry: { backoff: (): number => 60_000, maxPendingRetries: 1 },
            serializer: serializerMock,
          });

          const firstSend: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          const secondSend: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            2,
          );

          sender.settle(sentAt(sender, 0), 'released');
          await flushMicrotasks();
          sender.settle(sentAt(sender, 1), 'released');

          secondResult = await secondSend;

          await providerSetup.provider.close();

          firstResult = await firstSend;
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should give up the send over the limit', () => {
          expect((secondResult as Amqp1Dot0SendError).message).toBe(
            'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary" (gave up after 1 attempt: too many sends are waiting for a retry)',
          );
        });

        it('should give up the waiting send on close', () => {
          expect(firstResult).toStrictEqual(
            new Amqp1Dot0SendError(
              'AMQP 1.0 transport is closed (gave up after 1 attempt: closed while waiting for a retry)',
              {
                attempts: 1,
                cause: new Error(
                  'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary"',
                ),
                inDoubt: false,
                params: paramsFixture,
                reason: 'closed',
              },
            ),
          );
        });

        it('should call onSendFailure() for both sends', () => {
          expect(onSendFailureMock).toHaveBeenCalledTimes(2);
        });
      });

      describe.each<[string, Amqp1Dot0SendRetryOptions, string]>([
        [
          'shouldRetry() throws',
          {
            shouldRetry: (): boolean => {
              throw new Error('Broken policy');
            },
          },
          'AMQP 1.0 send retry policy failed: Broken policy',
        ],
        [
          'backoff() returns an invalid delay',
          { backoff: (): number => Number.NaN },
          'AMQP 1.0 sendRetry.backoff returned an invalid delay: NaN',
        ],
      ])(
        'when called, and %s',
        (
          _: string,
          sendRetry: Amqp1Dot0SendRetryOptions,
          expectedLog: string,
        ) => {
          let loggerMock: Mocked<Logger>;
          let providerSetup: ProviderSetup;
          let result: unknown;

          beforeAll(async () => {
            loggerMock = buildLoggerMock();

            providerSetup = await initializeSender({
              logger: loggerMock,
              sendRetry,
              serializer: serializerMock,
            });

            const sendResult: Promise<unknown> = captureError(async () =>
              providerSetup.provider.send(commandFixture, paramsFixture),
            );

            const sender: FakeRheaLink = await waitForSentMessages(
              providerSetup,
              1,
            );

            sender.settle(sentAt(sender, 0), 'released');

            result = await sendResult;
          });

          afterAll(async () => {
            await providerSetup.provider.close();

            vitest.clearAllMocks();
          });

          it('should call logger.error()', () => {
            expect(loggerMock.error).toHaveBeenCalledExactlyOnceWith(
              expectedLog,
            );
          });

          it('should throw an Amqp1Dot0SendError', () => {
            expect((result as Amqp1Dot0SendError).message).toBe(
              'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary" (gave up after 1 attempt: the retry policy failed)',
            );
          });
        },
      );

      describe('when called, and shouldRetry() closes the transport', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendRetry: {
              backoff: (): number => 60_000,
              shouldRetry: (): boolean => {
                void providerSetup.provider.close();

                return true;
              },
            },
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.settle(sentAt(sender, 0), 'released');

          result = await sendResult;
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should give up the send without waiting for the backoff', () => {
          expect((result as Amqp1Dot0SendError).message).toBe(
            'AMQP 1.0 transport is closed (gave up after 1 attempt: closed while waiting for a retry)',
          );
        });
      });

      describe('when called, and the connection goes down for good while waiting for a retry', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let sender: FakeRheaLink;

        beforeAll(async () => {
          providerSetup = await initializeSender({
            sendRetry: { backoff: (): number => 60_000 },
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          sender = await waitForSentMessages(providerSetup, 1);
          sender.settle(sentAt(sender, 0), 'released');
          await flushMicrotasks();

          providerSetup.rheaContainer
            .getConnection('primary')
            .disconnect(false);

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should not send the message again', () => {
          expect(sender.sent).toHaveLength(1);
        });

        it('should give up the send without waiting for the backoff', () => {
          expect(result).toStrictEqual(
            new Amqp1Dot0SendError(
              'AMQP 1.0 connection "primary" is down and will not reconnect (gave up after 1 attempt: the connection went down while waiting for a retry)',
              {
                attempts: 1,
                cause: new Error(
                  'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary"',
                ),
                inDoubt: false,
                params: paramsFixture,
                reason: 'disconnected',
              },
            ),
          );
        });
      });

      describe('when called, and the connection goes down for good', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;
        let shouldRetryMock: Mock<(error: Amqp1Dot0SendError) => boolean>;

        beforeAll(async () => {
          shouldRetryMock = vitest.fn().mockReturnValue(true);

          providerSetup = await initializeSender({
            sendRetry: {
              backoff: (): number => 0,
              shouldRetry: shouldRetryMock,
            },
            serializer: serializerMock,
          });

          let sender: FakeRheaLink | undefined;

          providerSetup.rheaContainer.onLinkAttached = (
            link: FakeRheaLink,
          ): void => {
            link.sendable.mockReturnValue(false);
            sender = link;
          };

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          await waitUntil((): boolean => sender !== undefined);
          await flushImmediates();

          providerSetup.rheaContainer
            .getConnection('primary')
            .disconnect(false);

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should not call shouldRetry()', () => {
          expect(shouldRetryMock).not.toHaveBeenCalled();
        });

        it('should throw an Amqp1Dot0SendError', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture(
              'AMQP 1.0 connection "primary" is down and will not reconnect',
              { reason: 'disconnected' },
            ),
          );
        });
      });
    });

    describe('having a closed provider with an onSendFailure callback', () => {
      describe('when called', () => {
        let onSendFailureMock: Mock<(failure: Amqp1Dot0SendFailure) => void>;
        let result: unknown;

        beforeAll(async () => {
          onSendFailureMock = vitest.fn();

          const providerSetup: ProviderSetup = await initializeSender({
            onSendFailure: onSendFailureMock,
          });

          await providerSetup.provider.close();

          result = await captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should call onSendFailure()', () => {
          expect(onSendFailureMock).toHaveBeenCalledExactlyOnceWith({
            error: result,
            message: commandFixture,
          });
        });

        it('should throw an Amqp1Dot0SendError', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture('AMQP 1.0 transport is closed', {
              attempts: 0,
              reason: 'closed',
            }),
          );
        });
      });
    });

    describe('having an onSendFailure callback that throws', () => {
      describe('when called, and the peer rejects the message', () => {
        let loggerMock: Mocked<Logger>;
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          loggerMock = buildLoggerMock();

          const serializerMock: Mocked<Amqp1Dot0Serializer> =
            buildSerializerMock();

          serializerMock.serialize.mockReturnValue(buildValueMessage('order'));

          providerSetup = await initializeSender({
            logger: loggerMock,
            onSendFailure: async (): Promise<void> => {
              throw new Error('Outbox unavailable');
            },
            serializer: serializerMock,
          });

          const sendResult: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(commandFixture, paramsFixture),
          );

          const sender: FakeRheaLink = await waitForSentMessages(
            providerSetup,
            1,
          );

          sender.settle(sender.sent[0] as FakeRheaSentMessage, 'rejected');

          result = await sendResult;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should call logger.error()', () => {
          expect(loggerMock.error).toHaveBeenCalledExactlyOnceWith(
            'AMQP 1.0 onSendFailure failed: Outbox unavailable',
          );
        });

        it('should throw an Amqp1Dot0SendError', () => {
          expect(result).toStrictEqual(
            buildSendErrorFixture(
              'AMQP 1.0 peer rejected the message sent to address "orders.create" on connection "primary"',
              { reason: 'rejected' },
            ),
          );
        });
      });
    });

    describe('having serializers at connection and provider level', () => {
      let addressSerializerMock: Mocked<Amqp1Dot0Serializer>;
      let providerSerializerMock: Mocked<Amqp1Dot0Serializer>;
      let providerSetup: ProviderSetup;

      beforeAll(async () => {
        addressSerializerMock = buildSerializerMock();
        providerSerializerMock = buildSerializerMock();

        addressSerializerMock.serialize.mockReturnValue(
          buildValueMessage('address'),
        );
        providerSerializerMock.serialize.mockReturnValue(
          buildValueMessage('provider'),
        );

        providerSetup = buildProvider({
          connections: [
            buildConnectionConfig('primary', {
              serializers: new Map([['orders.create', addressSerializerMock]]),
            }),
            buildConnectionConfig('secondary'),
          ],
          serializer: providerSerializerMock,
        });

        await providerSetup.provider.initialize(
          new Container(),
          ...routedThroughHandlers([
            createOrderOnPrimary(),
            createOrderOnPrimary({ connectionIdentifier: 'secondary' }),
          ]),
        );
      });

      afterAll(async () => {
        await providerSetup.provider.close();

        vitest.clearAllMocks();
      });

      describe.each<[string, string, Message]>([
        [
          'the connection with an address serializer',
          'primary',
          { body: 'address' },
        ],
        [
          'another connection with the same address',
          'secondary',
          { body: 'provider' },
        ],
      ])(
        'when called with %s',
        (_: string, connectionIdentifier: string, expectedMessage: Message) => {
          let sender: FakeRheaLink | undefined;

          beforeAll(async () => {
            const sendPromise: Promise<void> = providerSetup.provider.send(
              commandFixture,
              { address: 'orders.create', connectionIdentifier },
            );

            await waitUntil((): boolean => {
              sender = providerSetup.rheaContainer
                .getConnection(connectionIdentifier)
                .senders.at(-1);

              return sender?.sent.length === 1;
            });

            sender?.settle(
              sender.sent[0] as FakeRheaLink['sent'][number],
              'accepted',
            );

            await sendPromise;
          });

          it('should send the message built by the matching serializer', () => {
            expect(sender?.send).toHaveBeenCalledExactlyOnceWith(
              expectedMessage,
            );
          });
        },
      );
    });

    describe('having no serializer option', () => {
      describe('when called', () => {
        let messageFixture: Amqp1Dot0Message;
        let providerSetup: ProviderSetup;
        let sender: FakeRheaLink;

        beforeAll(async () => {
          messageFixture = buildValueMessage('json');

          providerSetup = await initializeSender();

          const jsonSerializer: Amqp1Dot0JsonSerializer = vitest.mocked(
            Amqp1Dot0JsonSerializer,
          ).mock.instances[0] as Amqp1Dot0JsonSerializer;

          vitest
            .mocked(jsonSerializer.serialize)
            .mockReturnValueOnce(messageFixture);

          const sendPromise: Promise<void> = providerSetup.provider.send(
            commandFixture,
            paramsFixture,
          );

          sender = await waitForSentMessages(providerSetup, 1);

          sender.settle(
            sender.sent[0] as FakeRheaLink['sent'][number],
            'accepted',
          );

          await sendPromise;
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should send the message built by the JSON serializer', () => {
          expect(sender.send).toHaveBeenCalledExactlyOnceWith({ body: 'json' });
        });
      });
    });
  });

  describe('.close', () => {
    describe('having an initialized provider with receivers and a pending send', () => {
      describe('when called twice', () => {
        let providerSetup: ProviderSetup;
        let sendResult: unknown;
        let nextSendResult: unknown;

        beforeAll(async () => {
          const serializerMock: Mocked<Amqp1Dot0Serializer> =
            buildSerializerMock();

          serializerMock.serialize.mockReturnValue(buildValueMessage('order'));

          providerSetup = buildProvider({
            connections: [
              buildConnectionConfig('primary', { listenersEnabled: true }),
            ],
            serializer: serializerMock,
          });

          await providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([createOrderOnPrimary()]),
          );

          const pendingSend: Promise<unknown> = captureError(async () =>
            providerSetup.provider.send(new CreateOrder('order-1'), {
              address: 'orders.create',
              connectionIdentifier: 'primary',
            }),
          );

          await waitUntil(
            (): boolean =>
              providerSetup.rheaContainer.getConnection('primary').senders[0]
                ?.sent.length === 1,
          );

          await Promise.all([
            providerSetup.provider.close(),
            providerSetup.provider.close(),
          ]);

          sendResult = await pendingSend;
          nextSendResult = await captureError(async () =>
            providerSetup.provider.send(new CreateOrder('order-2'), {
              address: 'orders.create',
              connectionIdentifier: 'primary',
            }),
          );
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should close the receiver, the sender and the connection once', () => {
          const connection: ReturnType<FakeRheaContainer['getConnection']> =
            providerSetup.rheaContainer.getConnection('primary');

          expect(connection.receivers[0]?.close).toHaveBeenCalledTimes(1);
          expect(connection.senders[0]?.close).toHaveBeenCalledTimes(1);
          expect(connection.close).toHaveBeenCalledTimes(1);
        });

        it('should reject the pending send', () => {
          expect((sendResult as Error).message).toBe(
            'AMQP 1.0 transport is closed',
          );
        });

        it('should reject later sends', () => {
          expect((nextSendResult as Error).message).toBe(
            'AMQP 1.0 transport is closed',
          );
        });
      });
    });

    describe('having an initialized provider with a send waiting for a retry', () => {
      async function setUpRetryingSend(
        backoff: number,
        onSendFailure?: (failure: Amqp1Dot0SendFailure) => void | Promise<void>,
      ): Promise<{
        handlerMock: Mocked<Amqp1Dot0MessageHandler>;
        providerSetup: ProviderSetup;
        sendResult: Promise<unknown>;
        sender: FakeRheaLink;
      }> {
        const handlerMock: Mocked<Amqp1Dot0MessageHandler> = buildHandlerMock();
        const serializerMock: Mocked<Amqp1Dot0Serializer> =
          buildSerializerMock();

        serializerMock.serialize.mockReturnValue(buildValueMessage('order'));

        const container: Container = new Container();

        container.bind(CreateOrderHandler).toConstantValue(handlerMock);

        const providerSetup: ProviderSetup = buildProvider({
          connections: [
            buildConnectionConfig('primary', { listenersEnabled: true }),
          ],
          sendRetry: { backoff: (): number => backoff },
          serializer: serializerMock,
          ...(onSendFailure === undefined ? {} : { onSendFailure }),
        });

        await providerSetup.provider.initialize(
          container,
          ...routedThroughHandlers([createOrderOnPrimary()]),
        );
        await flushImmediates();

        const sendResult: Promise<unknown> = captureError(async () =>
          providerSetup.provider.send(new CreateOrder('order-1'), {
            address: 'orders.create',
            connectionIdentifier: 'primary',
          }),
        );

        let sender: FakeRheaLink | undefined;

        await waitUntil((): boolean => {
          sender =
            providerSetup.rheaContainer.getConnection('primary').senders[0];

          return sender?.sent.length === 1;
        });

        const attachedSender: FakeRheaLink = sender as FakeRheaLink;

        attachedSender.settle(
          attachedSender.sent[0] as FakeRheaSentMessage,
          'released',
        );

        return {
          handlerMock,
          providerSetup,
          sender: attachedSender,
          sendResult,
        };
      }

      describe('when called with a drainTimeout, and the sends finish in time', () => {
        let connection: FakeRheaConnection;
        let connectionClosedBeforeDrain: boolean;
        let delivery: FakeRheaIncomingDelivery;
        let handlerMock: Mocked<Amqp1Dot0MessageHandler>;
        let laterSendResult: unknown;
        let receiver: FakeRheaLink;
        let sendResult: unknown;

        beforeAll(async () => {
          const setup: Awaited<ReturnType<typeof setUpRetryingSend>> =
            await setUpRetryingSend(30);

          handlerMock = setup.handlerMock;
          connection =
            setup.providerSetup.rheaContainer.getConnection('primary');

          const closePromise: Promise<void> =
            setup.providerSetup.provider.close({ drainTimeout: 5000 });

          const laterSend: Promise<unknown> = captureError(async () =>
            setup.providerSetup.provider.send(new CreateOrder('order-2'), {
              address: 'orders.create',
              connectionIdentifier: 'primary',
            }),
          );

          receiver = connection.receivers[0] as FakeRheaLink;
          receiver.add_credit.mockClear();

          delivery = receiver.receive({ body: 'order-3' });

          receiver.emit('receiver_open', { receiver });

          await waitUntil((): boolean => setup.sender.sent.length === 3);

          connectionClosedBeforeDrain = connection.close.mock.calls.length > 0;

          setup.sender.settle(
            setup.sender.sent[1] as FakeRheaSentMessage,
            'accepted',
          );
          setup.sender.settle(
            setup.sender.sent[2] as FakeRheaSentMessage,
            'accepted',
          );

          await closePromise;

          sendResult = await setup.sendResult;
          laterSendResult = await laterSend;
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should wait for the sends before closing the connection', () => {
          expect(connectionClosedBeforeDrain).toBe(false);
          expect(connection.close).toHaveBeenCalledTimes(1);
        });

        it('should resolve the retried send', () => {
          expect(sendResult).toBeUndefined();
        });

        it('should resolve a send made while draining', () => {
          expect(laterSendResult).toBeUndefined();
        });

        it('should leave messages received while draining unsettled', () => {
          expect(handlerMock.deserialize).not.toHaveBeenCalled();
          expect(delivery.accept).not.toHaveBeenCalled();
          expect(delivery.reject).not.toHaveBeenCalled();
        });

        it('should not grant credit while draining', () => {
          expect(receiver.add_credit).not.toHaveBeenCalled();
        });
      });

      describe('when called with a drainTimeout, and onSendFailure stores the given up send', () => {
        let closedBeforeStored: boolean;
        let onSendFailureMock: Mock<
          (failure: Amqp1Dot0SendFailure) => Promise<void>
        >;

        beforeAll(async () => {
          let store: () => void = (): void => {};

          onSendFailureMock = vitest.fn(
            async (): Promise<void> =>
              new Promise<void>((resolve: () => void): void => {
                store = resolve;
              }),
          );

          const setup: Awaited<ReturnType<typeof setUpRetryingSend>> =
            await setUpRetryingSend(60_000, onSendFailureMock);

          let closed: boolean = false;

          const closePromise: Promise<void> = setup.providerSetup.provider
            .close({ drainTimeout: 20 })
            .then((): void => {
              closed = true;
            });

          await waitUntil(
            (): boolean => onSendFailureMock.mock.calls.length === 1,
          );
          await flushImmediates();

          closedBeforeStored = closed;

          store();

          await closePromise;
          await setup.sendResult;
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should wait for onSendFailure() before resolving', () => {
          expect(closedBeforeStored).toBe(false);
        });
      });

      describe('when called, and a send to the closed transport is given up while waiting for onSendFailure()', () => {
        let result: unknown;

        beforeAll(async () => {
          let store: () => void = (): void => {};

          const onSendFailureMock: Mock<
            (failure: Amqp1Dot0SendFailure) => Promise<void>
          > = vitest
            .fn<(failure: Amqp1Dot0SendFailure) => Promise<void>>()
            .mockImplementationOnce(
              async (): Promise<void> =>
                new Promise<void>((resolve: () => void): void => {
                  store = resolve;
                }),
            )
            .mockImplementation(
              async (): Promise<void> => new Promise<void>((): void => {}),
            );

          const setup: Awaited<ReturnType<typeof setUpRetryingSend>> =
            await setUpRetryingSend(60_000, onSendFailureMock);

          const closePromise: Promise<void> =
            setup.providerSetup.provider.close();

          await waitUntil(
            (): boolean => onSendFailureMock.mock.calls.length === 1,
          );

          void captureError(async () =>
            setup.providerSetup.provider.send(new CreateOrder('order-2'), {
              address: 'orders.create',
              connectionIdentifier: 'primary',
            }),
          );

          await waitUntil(
            (): boolean => onSendFailureMock.mock.calls.length === 2,
          );

          store();

          result = await closePromise;
          await setup.sendResult;
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should resolve without waiting for the later onSendFailure() call', () => {
          expect(result).toBeUndefined();
        });
      });

      describe('when called with a drainTimeout, and the retry is not due in time', () => {
        let onSendFailureMock: Mock<(failure: Amqp1Dot0SendFailure) => void>;
        let sendResult: unknown;

        beforeAll(async () => {
          onSendFailureMock = vitest.fn();

          const setup: Awaited<ReturnType<typeof setUpRetryingSend>> =
            await setUpRetryingSend(60_000, onSendFailureMock);

          await setup.providerSetup.provider.close({ drainTimeout: 20 });

          sendResult = await setup.sendResult;
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should call onSendFailure()', () => {
          expect(onSendFailureMock).toHaveBeenCalledExactlyOnceWith({
            error: sendResult,
            message: new CreateOrder('order-1'),
          });
        });

        it('should give up the send', () => {
          expect(sendResult).toStrictEqual(
            new Amqp1Dot0SendError(
              'AMQP 1.0 transport is closed (gave up after 1 attempt: closed while waiting for a retry)',
              {
                attempts: 1,
                cause: new Error(
                  'AMQP 1.0 peer released the message sent to address "orders.create" on connection "primary"',
                ),
                inDoubt: false,
                params: {
                  address: 'orders.create',
                  connectionIdentifier: 'primary',
                },
                reason: 'closed',
              },
            ),
          );
        });
      });
    });

    describe('having an initialized provider', () => {
      describe('when called with an invalid drainTimeout', () => {
        let providerSetup: ProviderSetup;
        let result: unknown;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          await providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([createOrderOnPrimary()]),
          );

          result = await captureError(async () =>
            providerSetup.provider.close({ drainTimeout: -1 }),
          );
        });

        afterAll(async () => {
          await providerSetup.provider.close();

          vitest.clearAllMocks();
        });

        it('should not close the connection', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').close,
          ).not.toHaveBeenCalled();
        });

        it('should throw an Error', () => {
          expect(result).toStrictEqual(
            new Error(
              'AMQP 1.0 drainTimeout must be an integer between 0 and 2147483647 milliseconds',
            ),
          );
        });
      });

      describe('when called with a drainTimeout, and no send is in progress', () => {
        let providerSetup: ProviderSetup;

        beforeAll(async () => {
          providerSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          await providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([createOrderOnPrimary()]),
          );

          await providerSetup.provider.close({ drainTimeout: 60_000 });
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should close the connection', () => {
          expect(
            providerSetup.rheaContainer.getConnection('primary').close,
          ).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe('having an initialized provider whose connection waits to reconnect', () => {
      describe('when called', () => {
        let connection: FakeRheaConnection;

        beforeAll(async () => {
          const providerSetup: ProviderSetup = buildProvider({
            connections: [buildConnectionConfig('primary')],
          });

          await providerSetup.provider.initialize(
            new Container(),
            ...routedThroughHandlers([createOrderOnPrimary()]),
          );

          connection = providerSetup.rheaContainer.getConnection('primary');

          connection.set_reconnect.mockClear();
          connection.disconnect(true);

          await providerSetup.provider.close();
          await new Promise<void>((resolve: () => void): void => {
            setTimeout(resolve, 10);
          });
        });

        afterAll(() => {
          vitest.clearAllMocks();
        });

        it('should disable reconnection', () => {
          expect(connection.set_reconnect).toHaveBeenCalledExactlyOnceWith(
            false,
          );
        });

        it('should cancel the scheduled reconnection', () => {
          expect(connection.scheduled_reconnect).toBeUndefined();
          expect(connection.reconnect).not.toHaveBeenCalled();
        });
      });
    });
  });
});
