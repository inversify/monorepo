import { defineConfig } from '@prisma/orm-postgres/config';
import { definePrismaConfig } from 'prisma/config';

export default definePrismaConfig({
  orm: defineConfig({
    contract: './prisma/contract.prisma',
    db: {
      connection:
        process.env['DATABASE_URL'] ??
        'postgresql://inversify:inversify@127.0.0.1:5432/inversify',
    },
    output: './src/generated/prisma',
  }),
});
