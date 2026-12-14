import { beforeAll, describe, expect, it } from 'vitest';

import { placeOrders } from './commandIdentifier.js';

describe(placeOrders, () => {
  describe('when called', () => {
    let result: unknown;

    beforeAll(async () => {
      result = await placeOrders();
    });

    it('should handle both classes that share the identifier', () => {
      expect(result).toStrictEqual(['order-1', 'order-2']);
    });
  });
});
