import { beforeAll, describe, expect, it } from 'vitest';

import { getOrder } from './queryIdentifier.js';

describe(getOrder, () => {
  describe('when called', () => {
    let result: unknown;

    beforeAll(async () => {
      result = await getOrder();
    });

    it('should return the handler result for the shared identifier', () => {
      expect(result).toBe('order:order-2');
    });
  });
});
