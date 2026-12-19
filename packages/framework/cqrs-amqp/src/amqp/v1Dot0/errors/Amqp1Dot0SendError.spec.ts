import { beforeAll, describe, expect, it } from 'vitest';

import { type Amqp1Dot0SendErrorOptions } from './Amqp1Dot0SendError.js';
import { Amqp1Dot0SendError } from './Amqp1Dot0SendError.js';

describe(Amqp1Dot0SendError, () => {
  describe('.constructor', () => {
    describe('having options with a cause', () => {
      describe('when called', () => {
        let optionsFixture: Amqp1Dot0SendErrorOptions;
        let result: Amqp1Dot0SendError;

        beforeAll(() => {
          optionsFixture = {
            attempts: 2,
            cause: new Error('Peer released the message'),
            inDoubt: false,
            params: { address: 'orders', connectionIdentifier: 'broker' },
            reason: 'released',
          };

          result = new Amqp1Dot0SendError('Gave up', optionsFixture);
        });

        it('should return an Amqp1Dot0SendError', () => {
          expect(result).toBeInstanceOf(Error);
          expect(result.name).toBe('Amqp1Dot0SendError');
          expect(result.message).toBe('Gave up');
          expect(result.cause).toBe(optionsFixture.cause);
          expect(result.attempts).toBe(optionsFixture.attempts);
          expect(result.inDoubt).toBe(optionsFixture.inDoubt);
          expect(result.params).toBe(optionsFixture.params);
          expect(result.reason).toBe(optionsFixture.reason);
        });
      });
    });

    describe('having options without a cause', () => {
      describe('when called', () => {
        let result: Amqp1Dot0SendError;

        beforeAll(() => {
          result = new Amqp1Dot0SendError('Closed', {
            attempts: 0,
            inDoubt: false,
            params: { address: 'orders', connectionIdentifier: 'broker' },
            reason: 'closed',
          });
        });

        it('should not set a cause', () => {
          expect(Object.hasOwn(result, 'cause')).toBe(false);
        });
      });
    });
  });
});
