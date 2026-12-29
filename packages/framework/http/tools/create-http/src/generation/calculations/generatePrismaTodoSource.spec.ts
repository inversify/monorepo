import { beforeAll, describe, expect, it } from 'vitest';

import { generatePrismaTodoSource } from './generatePrismaTodoSource.js';

describe(generatePrismaTodoSource, () => {
  describe('when called', () => {
    let result: string;

    beforeAll(() => {
      result = generatePrismaTodoSource();
    });

    it('should name the Prisma row type of the Todo model', () => {
      expect(result).toContain(
        "import { type Models } from '../../../../generated/prisma/contract.d.js';",
      );
      expect(result).toContain(
        'export type PrismaTodo = Scalars<Models.public_Todo>;',
      );
    });
  });
});
