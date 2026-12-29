export function generatePrismaTodoSource(): string {
  return `import { type Scalars } from '@prisma/orm-postgres/components/runtime';

import { type Models } from '../../../../generated/prisma/contract.d.js';

export type PrismaTodo = Scalars<Models.public_Todo>;
`;
}
