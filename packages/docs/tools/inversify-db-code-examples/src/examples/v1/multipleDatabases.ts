// Begin-example
import { injectPrismaClient, PrismaContainerModule } from '@inversifyjs/prisma';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  Container,
  inject,
  injectable,
  type ServiceIdentifier,
} from 'inversify';

import { PrismaClient } from '../../generated/prisma/index.js';

export const analyticsDbClientServiceIdentifier: ServiceIdentifier<PrismaClient> =
  Symbol.for('AnalyticsPrismaClient');

export const analyticsDbUrlServiceIdentifier: ServiceIdentifier<string> =
  Symbol.for('AnalyticsDbUrl');

@injectable()
export class ReportService {
  constructor(
    // Main database: bound to the default identifier
    @injectPrismaClient
    private readonly mainDb: PrismaClient,
    // Secondary database: bound to a custom identifier
    @inject(analyticsDbClientServiceIdentifier)
    private readonly analyticsDb: PrismaClient,
  ) {}

  public async countUsers(): Promise<[number, number]> {
    return Promise.all([
      this.mainDb.user.count(),
      this.analyticsDb.user.count(),
    ]);
  }
}

export async function bootstrap(): Promise<ReportService> {
  const container: Container = new Container();

  container
    .bind(analyticsDbUrlServiceIdentifier)
    .toConstantValue(process.env['ANALYTICS_DATABASE_URL'] as string);

  container.load(
    new PrismaContainerModule({
      adapter: {
        build: (options: { connectionString: string }) => new PrismaPg(options),
      },
      options: {
        value: {
          connectionString: process.env['DATABASE_URL'] as string,
        },
      },
      PrismaClient,
    }),
    new PrismaContainerModule({
      adapter: {
        build: (options: { connectionString: string }) => new PrismaPg(options),
      },
      options: {
        clientServiceIdentifier: analyticsDbClientServiceIdentifier,
        factory: (connectionString: string) => ({ connectionString }),
        params: [analyticsDbUrlServiceIdentifier],
      },
      PrismaClient,
    }),
  );

  container.bind(ReportService).toSelf();

  return container.getAsync(ReportService);
}
// End-example
