import { beforeAll, describe, expect, it } from 'vitest';

import { publishWithFailure } from './eventHandlerFailure.js';

describe(publishWithFailure, () => {
  describe('when called', () => {
    let result: unknown;

    beforeAll(async () => {
      result = await publishWithFailure();
    });

    it('should run the handler that completes', () => {
      expect(result).toStrictEqual(['order-1']);
    });
  });
});
