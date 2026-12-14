import { beforeAll, describe, expect, it } from 'vitest';

import { publishWithLogger } from './cqrsLogger.js';

describe(publishWithLogger, () => {
  describe('when called', () => {
    let result: unknown;

    beforeAll(async () => {
      result = await publishWithLogger();
    });

    it('should publish the event with the provided logger', () => {
      expect(result).toStrictEqual(['order-1']);
    });
  });
});
