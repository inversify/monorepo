// Begin-example
import { injectPrismaClient, PrismaContainerModule } from '@inversifyjs/prisma';
import { type Scalars } from '@prisma/orm-postgres/components/runtime';
import postgres, { type PostgresClient } from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import { Container, injectable } from 'inversify';

import {
  type Contract,
  type Models,
} from '../../generated/prisma/contract.d.js';
import contractJson from '../../generated/prisma/contract.json' with { type: 'json' };

export type User = Scalars<Models.public_User>;

@injectable()
export class UserService {
  constructor(
    @injectPrismaClient
    private readonly prismaClient: PostgresClient<Contract>,
  ) {}

  public async createUser(
    email: string,
    name: string | null = null,
  ): Promise<User> {
    return this.prismaClient.orm.public.User.create({
      email,
      name,
    });
  }
}

export async function bootstrap(): Promise<UserService> {
  const container: Container = new Container();

  container.load(
    new PrismaContainerModule({
      client: {
        build: (options: { url: string }): PostgresClient<Contract> =>
          postgres({
            contract: contractFromJson<Contract>(contractJson),
            url: options.url,
          }),
      },
      options: {
        value: {
          url: process.env['DATABASE_URL'] as string,
        },
      },
    }),
  );

  container.bind(UserService).toSelf();

  return container.get(UserService);
}
// End-example
