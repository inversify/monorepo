// Begin-example
import { injectPrismaClient, PrismaContainerModule } from '@inversifyjs/prisma';
import postgres, { type PostgresClient } from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import {
  Container,
  inject,
  injectable,
  type ServiceIdentifier,
} from 'inversify';

import { type Contract } from '../../generated/prisma/contract.d.js';
import contractJson from '../../generated/prisma/contract.json' with { type: 'json' };

export const analyticsDbClientServiceIdentifier: ServiceIdentifier<
  PostgresClient<Contract>
> = Symbol.for('AnalyticsPrismaClient');

export const analyticsDbUrlServiceIdentifier: ServiceIdentifier<string> =
  Symbol.for('AnalyticsDbUrl');

@injectable()
export class ReportService {
  constructor(
    // Main database: bound to the default identifier
    @injectPrismaClient
    private readonly mainDb: PostgresClient<Contract>,
    // Secondary database: bound to a custom identifier
    @inject(analyticsDbClientServiceIdentifier)
    private readonly analyticsDb: PostgresClient<Contract>,
  ) {}

  public async countUsers(): Promise<[number, number]> {
    return Promise.all([
      this.#countUsers(this.mainDb),
      this.#countUsers(this.analyticsDb),
    ]);
  }

  async #countUsers(client: PostgresClient<Contract>): Promise<number> {
    const { total }: { total: number } = await client.orm.public.User.aggregate(
      (aggregate) => ({
        total: aggregate.count(),
      }),
    );

    return total;
  }
}

function buildPrismaClient(options: { url: string }): PostgresClient<Contract> {
  return postgres({
    contract: contractFromJson<Contract>(contractJson),
    url: options.url,
  });
}

export async function bootstrap(): Promise<ReportService> {
  const container: Container = new Container();

  container
    .bind(analyticsDbUrlServiceIdentifier)
    .toConstantValue(process.env['ANALYTICS_DATABASE_URL'] as string);

  container.load(
    new PrismaContainerModule({
      client: { build: buildPrismaClient },
      options: {
        value: {
          url: process.env['DATABASE_URL'] as string,
        },
      },
    }),
    new PrismaContainerModule({
      client: { build: buildPrismaClient },
      options: {
        clientServiceIdentifier: analyticsDbClientServiceIdentifier,
        factory: (url: string) => ({ url }),
        params: [analyticsDbUrlServiceIdentifier],
      },
    }),
  );

  container.bind(ReportService).toSelf();

  return container.getAsync(ReportService);
}
// End-example
