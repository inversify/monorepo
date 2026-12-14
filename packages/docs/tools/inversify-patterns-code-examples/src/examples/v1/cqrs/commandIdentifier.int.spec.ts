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

  describe('when called concurrently', () => {
    let firstResult: unknown;
    let secondResult: unknown;

    beforeAll(async () => {
      [firstResult, secondResult] = await Promise.all([
        placeOrders(),
        placeOrders(),
      ]);
    });

    it('should record each call on its own', () => {
      expect(firstResult).toStrictEqual(['order-1', 'order-2']);
      expect(secondResult).toStrictEqual(['order-1', 'order-2']);
    });
  });
});
