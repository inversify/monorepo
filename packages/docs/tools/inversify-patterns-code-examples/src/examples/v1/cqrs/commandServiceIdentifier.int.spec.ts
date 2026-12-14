import { beforeAll, describe, expect, it } from 'vitest';

import { placeOrder } from './commandServiceIdentifier.js';

describe(placeOrder, () => {
  describe('when called', () => {
    let result: unknown;

    beforeAll(async () => {
      result = await placeOrder();
    });

    it('should resolve the handler bound to the service identifier', () => {
      expect(result).toStrictEqual(['order-1']);
    });
  });
});
