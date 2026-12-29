import { DbAdapter, DEFAULT_DB_ADAPTER } from '../../models/DbAdapter.js';
import { type SourceImport } from '../models/BootstrapSourceModel.js';
import { type InitializeContainerSourceModel } from '../models/InitializeContainerSourceModel.js';

const LOGGER_CONTAINER_MODULE_IMPORT_PATH: string =
  '../../logger/containerModules/LoggerContainerModule.js';

const STATUS_CONTAINER_MODULE_IMPORT_PATH: string =
  '../../status/adapter/inversify/containerModules/StatusContainerModule.js';

const TODO_CONTAINER_MODULE_IMPORT_PATH: string =
  '../../todo/adapter/inversify/containerModules/TodoContainerModule.js';

const TODO_PRISMA_CONTAINER_MODULE_IMPORT_PATH: string =
  '../../todo/adapter/inversify/containerModules/TodoPrismaContainerModule.js';

const PRISMA_CONTRACT_IMPORT_PATH: string =
  '../../generated/prisma/contract.json';

const PRISMA_CONTRACT_TYPES_IMPORT_PATH: string =
  '../../generated/prisma/contract.d.js';

interface DbAdapterInitializeContainerFragments {
  imports: SourceImport[];
  initializeContainerBodyStatements: string[];
}

const DB_ADAPTER_INITIALIZE_CONTAINER_FRAGMENTS: Record<
  DbAdapter,
  DbAdapterInitializeContainerFragments
> = {
  [DbAdapter.prismaPostgresql]: {
    imports: [
      {
        moduleSpecifier: '@inversifyjs/prisma',
        namedImports: [{ name: 'PrismaContainerModule' }],
      },
      {
        defaultImport: 'postgres',
        moduleSpecifier: '@prisma/orm-postgres/runtime',
        namedImports: [{ isTypeOnly: true, name: 'PostgresClient' }],
      },
      {
        moduleSpecifier: '@prisma/orm-postgres/static',
        namedImports: [{ name: 'contractFromJson' }],
      },
      {
        moduleSpecifier: PRISMA_CONTRACT_TYPES_IMPORT_PATH,
        namedImports: [{ isTypeOnly: true, name: 'Contract' }],
      },
      {
        attributes: [{ name: 'type', value: 'json' }],
        defaultImport: 'contractJson',
        moduleSpecifier: PRISMA_CONTRACT_IMPORT_PATH,
      },
      {
        moduleSpecifier: TODO_CONTAINER_MODULE_IMPORT_PATH,
        namedImports: [{ name: 'TodoContainerModule' }],
      },
      {
        moduleSpecifier: TODO_PRISMA_CONTAINER_MODULE_IMPORT_PATH,
        namedImports: [{ name: 'TodoPrismaContainerModule' }],
      },
    ],
    initializeContainerBodyStatements: [
      'const { DATABASE_URL } = configService.get();',
      `container.load(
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
        url: DATABASE_URL,
      },
    },
  }),
);`,
      'container.load(new StatusContainerModule());',
      'container.load(new TodoContainerModule());',
      'container.load(new TodoPrismaContainerModule());',
    ],
  },
};

export function createInitializeContainerSourceModel(
  dbAdapter: DbAdapter = DEFAULT_DB_ADAPTER,
): InitializeContainerSourceModel {
  const dbAdapterFragments: DbAdapterInitializeContainerFragments =
    DB_ADAPTER_INITIALIZE_CONTAINER_FRAGMENTS[dbAdapter];

  return {
    imports: [
      {
        moduleSpecifier: 'inversify',
        namedImports: [{ name: 'Container' }],
      },
      {
        moduleSpecifier: LOGGER_CONTAINER_MODULE_IMPORT_PATH,
        namedImports: [{ name: 'LoggerContainerModule' }],
      },
      {
        moduleSpecifier: STATUS_CONTAINER_MODULE_IMPORT_PATH,
        namedImports: [{ name: 'StatusContainerModule' }],
      },
      ...dbAdapterFragments.imports,
    ],
    initializeContainerBodyStatements: [
      'const configService: ConfigService<AppConfig> = container.get(configServiceIdentifier);',
      'const { LOG_LEVELS } = configService.get();',
      'container.load(new LoggerContainerModule({ logTypes: LOG_LEVELS }));',
      ...dbAdapterFragments.initializeContainerBodyStatements,
    ],
  };
}
