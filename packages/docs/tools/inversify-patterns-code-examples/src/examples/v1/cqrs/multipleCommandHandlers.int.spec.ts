import { beforeAll, describe, expect, it } from 'vitest';

import { placeOrder } from './multipleCommandHandlers.js';

describe(placeOrder, () => {
  describe('when called', () => {
    let result: unknown;

    beforeAll(async () => {
      result = await placeOrder();
    });

    it('should await every handler in registration order', () => {
      expect(result).toStrictEqual(['reserve:order-1', 'charge:order-1']);
    });
  });
});
