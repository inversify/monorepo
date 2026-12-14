import { beforeAll, describe, expect, it } from 'vitest';

import { placeAndReadOrder } from './gettingStarted.js';

describe(placeAndReadOrder, () => {
  describe('when called', () => {
    let result: unknown;

    beforeAll(async () => {
      result = await placeAndReadOrder();
    });

    it('should return the stored order', () => {
      expect(result).toStrictEqual({
        id: 'order-1',
        sku: 'sku-1',
      });
    });
  });
});
