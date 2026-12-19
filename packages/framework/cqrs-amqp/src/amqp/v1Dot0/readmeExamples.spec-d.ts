import { describe, expectTypeOf, it } from 'vitest';

import {
  type Amqp1Dot0CloseOptions,
  type Amqp1Dot0ConnectionConfig,
  type Amqp1Dot0ConnectionOptions,
  type Amqp1Dot0Message,
  type Amqp1Dot0SendError,
  type Amqp1Dot0SendFailure,
  type Amqp1Dot0SendRetryOptions,
  type Amqp1Dot0Serializer,
  type Amqp1Dot0TransportProviderOptions,
} from './index.js';

// Outside the test: the predicate's conditional is the example itself.
const sendRetry: Amqp1Dot0SendRetryOptions = {
  shouldRetry: (error: Amqp1Dot0SendError): boolean =>
    error.reason !== 'rejected' && error.reason !== 'undeliverable',
};

describe('README examples', () => {
  it('should accept the connection examples', () => {
    const options: Amqp1Dot0TransportProviderOptions = {
      connections: [
        {
          connectionOptions: { host: 'broker.internal', port: 5672 },
          identifier: 'broker',
        },
        {
          connectionOptions: {
            host: 'my-namespace.servicebus.windows.net',
            port: 5671,
            sasl: {
              mechanism: 'plain',
              password: 'secret',
              username: 'orders-service',
            },
            tls: {},
          },
          identifier: Symbol.for('cloud'),
        },
      ],
    };

    expectTypeOf(options).toEqualTypeOf<Amqp1Dot0TransportProviderOptions>();
  });

  it('should accept the serializer and concurrency examples', () => {
    const connectionOptions: Amqp1Dot0ConnectionOptions = {
      host: 'localhost',
      port: 5672,
    };

    const subjectSerializer: Amqp1Dot0Serializer = {
      serialize: (command: object): Amqp1Dot0Message => ({
        body: {
          kind: 'data',
          sections: [Buffer.from(JSON.stringify(command))],
        },
        properties: { subject: command.constructor.name },
      }),
    };

    const config: Amqp1Dot0ConnectionConfig = {
      connectionOptions,
      identifier: 'broker',
      listenersEnabled: true,
      receiverOptions: {
        creditWindow: 10,
        source: { durable: 'configuration' },
      },
      serializers: new Map([['orders.shared', subjectSerializer]]),
    };

    expectTypeOf(config).toEqualTypeOf<Amqp1Dot0ConnectionConfig>();
  });

  it('should accept the send timeout example', () => {
    const connectionOptions: Amqp1Dot0ConnectionOptions = {
      host: 'localhost',
      port: 5672,
    };

    const options: Amqp1Dot0TransportProviderOptions = {
      connections: [{ connectionOptions, identifier: 'broker' }],
      sendTimeout: 5000,
    };

    expectTypeOf(options).toEqualTypeOf<Amqp1Dot0TransportProviderOptions>();
  });

  it('should accept the retry examples', () => {
    const connectionOptions: Amqp1Dot0ConnectionOptions = {
      host: 'localhost',
      port: 5672,
    };

    const errorMessages: string[] = [];

    const options: Amqp1Dot0TransportProviderOptions = {
      connections: [{ connectionOptions, identifier: 'broker' }],
      onSendFailure: ({ error, message }: Amqp1Dot0SendFailure): void => {
        errorMessages.push(
          `Gave up ${message.constructor.name} after ${error.attempts.toString()} attempts: ${error.reason}`,
        );
      },
      sendRetry: {
        maxAttempts: 10,
        maxElapsedTime: 60_000,
        maxPendingRetries: 10_000,
      },
      sendTimeout: 5000,
    };

    const closeOptions: Amqp1Dot0CloseOptions = { drainTimeout: 10_000 };

    expectTypeOf(options).toEqualTypeOf<Amqp1Dot0TransportProviderOptions>();
    expectTypeOf(sendRetry).toEqualTypeOf<Amqp1Dot0SendRetryOptions>();
    expectTypeOf(closeOptions).toEqualTypeOf<Amqp1Dot0CloseOptions>();
  });
});
