import { beforeAll, describe, expect, it } from 'vitest';

import { publishOrderPlaced } from './events.js';

describe(publishOrderPlaced, () => {
  describe('when called', () => {
    let result: unknown;

    beforeAll(async () => {
      result = await publishOrderPlaced();
    });

    it('should return before the handlers finish', () => {
      expect(result).toStrictEqual({
        afterHandlers: ['notify:order-1', 'audit:order-1'],
        afterSend: [],
      });
    });
  });
});
