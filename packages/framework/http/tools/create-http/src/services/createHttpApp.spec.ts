import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { ApiStyle } from '../models/ApiStyle.js';
import { DbAdapter } from '../models/DbAdapter.js';
import { HttpAdapter } from '../models/HttpAdapter.js';
import { PackageManager } from '../models/PackageManager.js';
import { createHttpApp } from './createHttpApp.js';

describe(createHttpApp, () => {
  describe('having a target path and pnpm package manager', () => {
    describe('when called', () => {
      let projectPath: string;
      let temporaryRoot: string;

      beforeAll(async () => {
        temporaryRoot = await fs.mkdtemp(
          path.join(os.tmpdir(), 'create-http-'),
        );
        projectPath = path.join(temporaryRoot, 'demo-app');

        await createHttpApp({
          apiStyle: ApiStyle.codeFirst,
          dbAdapter: DbAdapter.prismaPostgresql,
          httpAdapter: HttpAdapter.express,
          packageManager: PackageManager.pnpm,
          targetPath: projectPath,
        });
      });

      afterAll(async () => {
        await fs.rm(temporaryRoot, { force: true, recursive: true });
      });

      it('should create the expected project files', async () => {
        const packageJson: unknown = JSON.parse(
          await fs.readFile(path.join(projectPath, 'package.json'), 'utf8'),
        );

        const gitIgnoreContents: string = await fs.readFile(
          path.join(projectPath, '.gitignore'),
          'utf8',
        );

        const agentSkillContents: string = await fs.readFile(
          path.join(projectPath, '.agents/skills/add-resource/SKILL.md'),
          'utf8',
        );
        const claudeSkillContents: string = await fs.readFile(
          path.join(projectPath, '.claude/skills/add-resource/SKILL.md'),
          'utf8',
        );

        expect(claudeSkillContents).toBe(agentSkillContents);
        expect(agentSkillContents).toContain('name: add-resource');
        expect(agentSkillContents).toContain('prisma/contract.prisma');
        expect(agentSkillContents).toContain(
          'src/app/scripts/initializeContainer.ts',
        );
        expect(agentSkillContents).toContain(
          'Add request and response API models with the OpenAPI 3.2 schema decorators',
        );
        expect(agentSkillContents).toContain(
          'Keep HTTP decorators and request models out of domain and application layers.',
        );
        expect(agentSkillContents).toContain(
          'Domain models must be interfaces, not classes.',
        );
        expect(agentSkillContents).not.toContain('This app is schema first.');
        expect(agentSkillContents).toContain('Prisma columns are snake_case');
        expect(agentSkillContents).toContain(
          'do not copy that as camelCase in Prisma',
        );

        const tsconfigContents: string = await fs.readFile(
          path.join(projectPath, 'tsconfig.json'),
          'utf8',
        );

        expect(tsconfigContents).toContain(
          '"@inversifyjs/foundation-typescript-config/tsconfig.base.esm.json"',
        );
        expect(tsconfigContents).toContain('"outDir": "./dist"');
        expect(tsconfigContents).toContain('"emitDecoratorMetadata": true');
        expect(tsconfigContents).toContain('"types": ["node"]');
        await expect(
          fs.access(path.join(projectPath, 'tsconfig.esm.json')),
        ).rejects.toThrow();

        const oxlintConfigContents: string = await fs.readFile(
          path.join(projectPath, 'oxlint.config.ts'),
          'utf8',
        );

        expect(oxlintConfigContents).toContain(
          '@inversifyjs/foundation-oxlint-config',
        );
        expect(oxlintConfigContents).toContain(
          "ignorePatterns: ['src/generated/**']",
        );

        await expect(
          fs.readFile(path.join(projectPath, 'oxfmt.config.ts'), 'utf8'),
        ).resolves.toContain('@inversifyjs/foundation-oxfmt-config');
        await expect(
          fs.access(path.join(projectPath, 'eslint.config.mjs')),
        ).rejects.toMatchObject({
          code: 'ENOENT',
        });
        await expect(
          fs.access(path.join(projectPath, 'prettier.config.mjs')),
        ).rejects.toMatchObject({
          code: 'ENOENT',
        });

        const indexSource: string = await fs.readFile(
          path.join(projectPath, 'src/index.ts'),
          'utf8',
        );

        expect(indexSource).toContain(
          "import { bootstrap } from './app/scripts/bootstrap.js';",
        );
        expect(indexSource).toContain('await bootstrap();');

        const initializeContainerSource: string = await fs.readFile(
          path.join(projectPath, 'src/app/scripts/initializeContainer.ts'),
          'utf8',
        );
        const provideOpenApiSource: string = await fs.readFile(
          path.join(projectPath, 'src/app/scripts/provideOpenApi.ts'),
          'utf8',
        );
        const bootstrapSource: string = await fs.readFile(
          path.join(projectPath, 'src/app/scripts/bootstrap.ts'),
          'utf8',
        );

        expect(initializeContainerSource).toContain(
          'export async function initializeContainer(): Promise<Container>',
        );
        expect(initializeContainerSource).toContain(
          'export type AppConfig = z.infer<typeof appConfigSchema>',
        );
        expect(provideOpenApiSource).toContain(
          'export function provideOpenApi(container: Container): SwaggerUiProvider',
        );
        await expect(
          fs.access(
            path.join(projectPath, 'src/app/scripts/generateApiTypes.ts'),
          ),
        ).rejects.toMatchObject({
          code: 'ENOENT',
        });
        await expect(
          fs.access(path.join(projectPath, 'src/generated/api/index.ts')),
        ).rejects.toMatchObject({
          code: 'ENOENT',
        });
        expect(bootstrapSource).toContain("from './initializeContainer.js'");
        expect(bootstrapSource).toContain('initializeContainer');
        expect(bootstrapSource).toContain('AppConfig');
        expect(bootstrapSource).toContain(
          "import { provideOpenApi } from './provideOpenApi.js';",
        );
        expect(bootstrapSource).toContain(
          'export async function bootstrap(): Promise<void>',
        );
        expect(bootstrapSource).toContain('InversifyExpressHttpAdapter');
        expect(bootstrapSource).toContain(
          'const app: express.Application = await adapter.build();',
        );
        expect(bootstrapSource).toContain("from '@inversifyjs/config'");
        expect(bootstrapSource).toContain('configServiceIdentifier');
        expect(initializeContainerSource).toContain('ConfigContainerModule');
        expect(initializeContainerSource).toMatch(
          /^ {2}const container: Container = new Container\(\);$/m,
        );
        expect(initializeContainerSource).toContain(
          "import { envFile } from '@inversifyjs/config-dotenv';",
        );
        expect(initializeContainerSource).toContain("import { z } from 'zod';");
        expect(initializeContainerSource).toContain(
          'await container.loadAsync(configModule);',
        );
        expect(initializeContainerSource).toContain('DATABASE_URL');
        expect(initializeContainerSource).toContain('DEV_PROFILER_ENABLED');
        expect(initializeContainerSource).toContain(
          'z.stringbool().default(false)',
        );
        expect(initializeContainerSource).toContain('LOG_LEVELS');
        expect(bootstrapSource).toContain(
          "import { type HttpInsightsProvider } from '@inversifyjs/http-insights';",
        );
        expect(bootstrapSource).toContain('if (DEV_PROFILER_ENABLED)');
        expect(bootstrapSource).toContain('insightsProvider.getEventSink()');
        expect(bootstrapSource).toContain("from '@inversifyjs/logger'");
        expect(initializeContainerSource).toContain('LoggerContainerModule');
        expect(bootstrapSource).toContain('loggerFactoryIdentifier');
        expect(bootstrapSource).toContain(
          "const logger: Logger = loggerFactory('Bootstrap');",
        );
        expect(bootstrapSource).toContain('logger.info(');
        expect(bootstrapSource).not.toContain('console.log');
        expect(initializeContainerSource).toContain(
          "import { PrismaContainerModule } from '@inversifyjs/prisma';",
        );
        expect(initializeContainerSource).toContain(
          "import postgres, { type PostgresClient } from '@prisma/orm-postgres/runtime';",
        );
        expect(initializeContainerSource).toContain(
          "import contractJson from '../../generated/prisma/contract.json' with { type: 'json' };",
        );
        expect(initializeContainerSource).toContain(
          "import { StatusContainerModule } from '../../status/adapter/inversify/containerModules/StatusContainerModule.js';",
        );
        expect(initializeContainerSource).toContain(
          "import { TodoContainerModule } from '../../todo/adapter/inversify/containerModules/TodoContainerModule.js';",
        );
        expect(initializeContainerSource).toContain(
          "import { TodoPrismaContainerModule } from '../../todo/adapter/inversify/containerModules/TodoPrismaContainerModule.js';",
        );
        expect(initializeContainerSource).toContain(
          'container.load(new StatusContainerModule());',
        );
        expect(initializeContainerSource).toContain(
          'container.load(new TodoContainerModule());',
        );
        expect(initializeContainerSource).toContain(
          'container.load(new TodoPrismaContainerModule());',
        );
        expect(bootstrapSource).toContain(
          'const container: Container = await initializeContainer();',
        );
        expect(bootstrapSource).toContain(
          'const { DEV_PROFILER_ENABLED, PORT } = configService.get();',
        );
        expect(bootstrapSource).toContain(
          "import { type SwaggerUiProvider } from '@inversifyjs/http-open-api/v3Dot2';",
        );
        expect(bootstrapSource).toContain(
          "import { InversifyValidationErrorFilter } from '@inversifyjs/http-validation';",
        );
        expect(bootstrapSource).toContain(
          "import { OpenApiValidationPipe } from '@inversifyjs/open-api-validation/v3Dot2';",
        );
        expect(bootstrapSource).toContain(
          'const swaggerProvider: SwaggerUiProvider = provideOpenApi(container);',
        );
        expect(provideOpenApiSource).toContain("path: '/docs'");
        expect(provideOpenApiSource).toContain(
          'swaggerUiProvider.provide(container);',
        );
        expect(bootstrapSource).toContain('adapter.useGlobalPipe(');
        expect(bootstrapSource).toContain(
          'new OpenApiValidationPipe(swaggerProvider.openApiObject)',
        );
        expect(bootstrapSource).toContain(
          'adapter.useGlobalFilters(InversifyValidationErrorFilter);',
        );

        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/logger/containerModules/LoggerContainerModule.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain('return new ConsoleLogger(context, options);');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/logger/models/loggerFactoryIdentifier.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain('loggerFactoryIdentifier');

        await expect(
          fs.readFile(
            path.join(projectPath, 'src/status/domain/models/Status.ts'),
            'utf8',
          ),
        ).resolves.toContain('export interface Status');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/status/api/controllers/StatusController.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain("@Controller('/v1/status')");
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/status/api/controllers/StatusController.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain("@OasTag('Status')");
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/status/adapter/inversify/containerModules/StatusContainerModule.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'options.bind(StatusController).toSelf().inSingletonScope();',
        );
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/status/adapter/inversify/containerModules/StatusContainerModule.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'options.bind(StatusV1FromStatusBuilder).toSelf().inSingletonScope();',
        );
        await expect(
          fs.readFile(
            path.join(projectPath, 'src/status/api/models/StatusV1.ts'),
            'utf8',
          ),
        ).resolves.toContain('export class StatusV1');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/status/api/builders/StatusV1FromStatusBuilder.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'export class StatusV1FromStatusBuilder implements Builder<Status, StatusV1>',
        );

        await expect(
          fs.readFile(
            path.join(projectPath, 'src/todo/domain/models/Todo.ts'),
            'utf8',
          ),
        ).resolves.toContain('export interface Todo');
        await expect(
          fs.readFile(
            path.join(projectPath, 'src/todo/domain/models/Todo.ts'),
            'utf8',
          ),
        ).resolves.toContain('createdAt: Date');
        await expect(
          fs.readFile(
            path.join(projectPath, 'src/common/domain/modules/Builder.ts'),
            'utf8',
          ),
        ).resolves.toContain('export interface Builder<TInput, TOutput>');
        await expect(
          fs.readFile(
            path.join(projectPath, 'src/common/domain/modules/Handler.ts'),
            'utf8',
          ),
        ).resolves.toContain('export interface Handler<TInput, TOutput>');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/application/ports/TodoPersistencePort.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain('export interface TodoPersistencePort');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/application/handlers/GetTodoUseCaseHandler.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain('export class GetTodoUseCaseHandler');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/api/controllers/TodoController.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain("@Controller('/v1/todos')");
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/api/controllers/TodoController.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain('@ValidatedBody() body: CreateTodoV1RequestBody');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/api/controllers/TodoController.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain('@Get()');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/api/controllers/TodoController.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain("@Get('/:id')");
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/api/controllers/TodoController.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain("@Patch('/:id')");
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/api/controllers/TodoController.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain("@Delete('/:id')");
        await expect(
          fs.readFile(
            path.join(projectPath, 'src/todo/api/models/TodoV1.ts'),
            'utf8',
          ),
        ).resolves.toContain('export class TodoV1');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/api/models/CreateTodoV1RequestBody.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain('export class CreateTodoV1RequestBody');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/api/models/PaginatedTodosV1Response.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain('export class PaginatedTodosV1Response');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/api/models/UpdateTodoV1RequestBody.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain('export class UpdateTodoV1RequestBody');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/api/builders/TodoV1FromTodoBuilder.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'export class TodoV1FromTodoBuilder implements Builder<Todo, TodoV1>',
        );
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/adapter/prisma/adapters/PrismaTodoPersistenceAdapter.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'export class PrismaTodoPersistenceAdapter implements TodoPersistencePort',
        );
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/adapter/prisma/builders/TodoFromPrismaTodoBuilder.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'export class TodoFromPrismaTodoBuilder implements Builder<PrismaTodo, Todo>',
        );
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/adapter/inversify/containerModules/TodoContainerModule.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'options.bind(TodoController).toSelf().inSingletonScope();',
        );
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/adapter/inversify/containerModules/TodoContainerModule.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'options.bind(GetTodoUseCaseHandler).toSelf().inSingletonScope();',
        );
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/adapter/inversify/containerModules/TodoContainerModule.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'options.bind(TodoV1FromTodoBuilder).toSelf().inSingletonScope();',
        );
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/adapter/inversify/containerModules/TodoPrismaContainerModule.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain('todoPersistencePortIdentifier');
        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/adapter/inversify/containerModules/TodoPrismaContainerModule.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'options.bind(TodoFromPrismaTodoBuilder).toSelf().inSingletonScope();',
        );

        expect(gitIgnoreContents).toContain('.inversify/');
        expect(gitIgnoreContents).toContain('node_modules/');
        expect(gitIgnoreContents).toContain('src/generated/prisma/');
        expect(gitIgnoreContents).not.toMatch(/^generated\/$/m);
        expect(gitIgnoreContents).not.toContain('src/generated/\n');
        expect(gitIgnoreContents).not.toContain('src/generated/api');
        expect(gitIgnoreContents).toContain('npm-debug.log*');
        expect(gitIgnoreContents).toContain('yarn-debug.log*');
        expect(gitIgnoreContents).toContain('.pnpm-debug.log*');
        expect(gitIgnoreContents).toContain('.yarn/*');
        expect(gitIgnoreContents).toContain('!.yarn/releases');
        expect(gitIgnoreContents).toContain('.pnpm-store/');

        const envContents: string = await fs.readFile(
          path.join(projectPath, '.env'),
          'utf8',
        );

        expect(envContents).toContain('NODE_ENV=development');
        expect(envContents).toContain('PORT=3000');
        expect(envContents).toContain('DEV_PROFILER_ENABLED=true');
        expect(envContents).toContain('LOG_LEVELS=error,warn,info');
        expect(envContents).toContain('DATABASE_URL=');

        const envExampleContents: string = await fs.readFile(
          path.join(projectPath, '.env.example'),
          'utf8',
        );

        expect(envExampleContents).toContain('NODE_ENV=development');
        expect(envExampleContents).toContain('PORT=3000');
        expect(envExampleContents).toContain('DEV_PROFILER_ENABLED=true');
        expect(envExampleContents).toContain('LOG_LEVELS=error,warn,info');
        expect(envExampleContents).toContain('DATABASE_URL=');

        const dockerComposeContents: string = await fs.readFile(
          path.join(projectPath, 'docker-compose.yml'),
          'utf8',
        );

        expect(dockerComposeContents).toMatch(/image:\s*postgres:\d+-alpine/);
        expect(dockerComposeContents).toContain("'127.0.0.1:5432:5432'");
        expect(dockerComposeContents).toMatch(
          /^\s*- postgres_data:\/var\/lib\/postgresql$/m,
        );

        const pnpmWorkspaceContents: string = await fs.readFile(
          path.join(projectPath, 'pnpm-workspace.yaml'),
          'utf8',
        );

        expect(pnpmWorkspaceContents).toContain('allowBuilds:');
        expect(pnpmWorkspaceContents).toContain('better-sqlite3: true');
        expect(pnpmWorkspaceContents).toContain('prisma: true');
        expect(pnpmWorkspaceContents).toContain('esbuild: true');
        expect(pnpmWorkspaceContents).toContain("'@prisma/engines': true");
        expect(pnpmWorkspaceContents).not.toContain('blockExoticSubdeps');

        const prismaConfigContents: string = await fs.readFile(
          path.join(projectPath, 'prisma.config.ts'),
          'utf8',
        );

        expect(prismaConfigContents).toContain("import 'dotenv/config'");
        expect(prismaConfigContents).toContain("from 'prisma/config'");

        expect(prismaConfigContents).toContain(
          "contract: './prisma/contract.prisma'",
        );
        expect(prismaConfigContents).toContain(
          "output: './src/generated/prisma'",
        );

        const prismaContract: string = await fs.readFile(
          path.join(projectPath, 'prisma/contract.prisma'),
          'utf8',
        );

        expect(prismaContract).toMatch(/^\/\/ use prisma-8$/m);
        expect(prismaContract).toContain('+postgres18');
        expect(prismaContract).toContain('model Todo');
        expect(prismaContract).toContain('description');
        expect(prismaContract).toContain('deleted_at');

        await expect(
          fs.readdir(path.join(projectPath, 'prisma/migrations/app')),
        ).resolves.toStrictEqual([
          expect.stringMatching(/_init$/) as string,
          'refs',
        ]);

        await expect(
          fs.readFile(
            path.join(
              projectPath,
              'src/todo/adapter/prisma/models/PrismaTodo.ts',
            ),
            'utf8',
          ),
        ).resolves.toContain(
          'export type PrismaTodo = Scalars<Models.public_Todo>;',
        );

        expect(packageJson).toMatchObject({
          dependencies: {
            '@inversifyjs/config': expect.any(String) as string,
            '@inversifyjs/config-dotenv': expect.any(String) as string,
            '@inversifyjs/http-core': expect.any(String) as string,
            '@inversifyjs/http-express': expect.any(String) as string,
            '@inversifyjs/http-insights': expect.any(String) as string,
            '@inversifyjs/http-open-api': expect.any(String) as string,
            '@inversifyjs/http-validation': expect.any(String) as string,
            '@inversifyjs/logger': expect.any(String) as string,
            '@inversifyjs/open-api-types': expect.any(String) as string,
            '@inversifyjs/open-api-validation': expect.any(String) as string,
            '@inversifyjs/prisma': expect.any(String) as string,
            '@prisma/orm-family-sql': expect.any(String) as string,
            '@prisma/orm-framework': expect.any(String) as string,
            '@prisma/orm-postgres': expect.any(String) as string,
            '@prisma/orm-target-postgres': expect.any(String) as string,
            '@prisma/orm-toolchain': expect.any(String) as string,
            ajv: expect.any(String) as string,
            'ajv-formats': expect.any(String) as string,
            express: expect.any(String) as string,
            inversify: expect.any(String) as string,
            pg: expect.any(String) as string,
            winston: expect.any(String) as string,
            zod: expect.any(String) as string,
          },
          name: 'demo-app',
          packageManager: expect.stringMatching(/^pnpm@/) as string,
          scripts: {
            build: 'prisma contract emit && tsc',
            'db:generate': 'prisma contract emit',
            'db:migrate': 'prisma contract emit && prisma db migrate',
            format: 'oxfmt --write ./src',
            lint: 'oxlint ./src',
            serve: 'node ./dist/index.js',
          },
        });
        expect(
          (packageJson as { dependencies: Record<string, string> })
            .dependencies,
        ).not.toHaveProperty('fastify');
        expect(
          (packageJson as { dependencies: Record<string, string> })
            .dependencies,
        ).not.toHaveProperty('@inversifyjs/http-fastify');
        expect(
          (packageJson as { devDependencies: Record<string, string> })
            .devDependencies,
        ).toMatchObject({
          '@inversifyjs/foundation-oxfmt-config': expect.any(String) as string,
          '@inversifyjs/foundation-oxlint-config': expect.any(String) as string,
          '@inversifyjs/foundation-typescript-config': expect.any(
            String,
          ) as string,
          '@types/express': expect.any(String) as string,
          dotenv: expect.any(String) as string,
          oxfmt: expect.any(String) as string,
          oxlint: expect.any(String) as string,
          'oxlint-tsgolint': expect.any(String) as string,
          prisma: expect.any(String) as string,
          typescript: expect.any(String) as string,
        });
        expect(
          (packageJson as { devDependencies: Record<string, string> })
            .devDependencies,
        ).not.toHaveProperty('@inversifyjs/open-api-2-typescript');
        expect(
          (packageJson as { devDependencies: Record<string, string> })
            .devDependencies,
        ).not.toHaveProperty('tsx');
      });
    });
  });

  describe('having a target path and yarn package manager', () => {
    describe('when called', () => {
      let projectPath: string;
      let temporaryRoot: string;

      beforeAll(async () => {
        temporaryRoot = await fs.mkdtemp(
          path.join(os.tmpdir(), 'create-http-yarn-'),
        );
        projectPath = path.join(temporaryRoot, 'demo-app');

        await createHttpApp({
          apiStyle: ApiStyle.codeFirst,
          dbAdapter: DbAdapter.prismaPostgresql,
          httpAdapter: HttpAdapter.express,
          packageManager: PackageManager.yarn,
          targetPath: projectPath,
        });
      });

      afterAll(async () => {
        await fs.rm(temporaryRoot, { force: true, recursive: true });
      });

      it('should pin Yarn Berry and write .yarnrc.yml', async () => {
        const packageJson: unknown = JSON.parse(
          await fs.readFile(path.join(projectPath, 'package.json'), 'utf8'),
        );

        expect(packageJson).toMatchObject({
          dependenciesMeta: {
            '@prisma/engines': {
              built: true,
            },
            '@scarf/scarf': {
              built: true,
            },
            'better-sqlite3': {
              built: true,
            },
            prisma: {
              built: true,
            },
          },
          name: 'demo-app',
          packageManager: expect.stringMatching(/^yarn@/) as string,
        });

        const yarnRcContents: string = await fs.readFile(
          path.join(projectPath, '.yarnrc.yml'),
          'utf8',
        );

        expect(yarnRcContents).toContain('enableScripts: false');
        expect(yarnRcContents).toContain('nodeLinker: node-modules');
        expect(yarnRcContents).not.toContain('dependenciesMeta:');

        await expect(
          fs.access(path.join(projectPath, 'pnpm-workspace.yaml')),
        ).rejects.toMatchObject({
          code: 'ENOENT',
        });
      });
    });
  });

  describe('having a target path, pnpm, and schema-first', () => {
    describe('when called', () => {
      let projectPath: string;
      let temporaryRoot: string;

      beforeAll(async () => {
        temporaryRoot = await fs.mkdtemp(
          path.join(os.tmpdir(), 'create-http-schema-first-'),
        );
        projectPath = path.join(temporaryRoot, 'demo-app');

        await createHttpApp({
          apiStyle: ApiStyle.schemaFirst,
          dbAdapter: DbAdapter.prismaPostgresql,
          httpAdapter: HttpAdapter.express,
          packageManager: PackageManager.pnpm,
          targetPath: projectPath,
        });
      });

      afterAll(async () => {
        await fs.rm(temporaryRoot, { force: true, recursive: true });
      });

      it('should scaffold JSON schemas, generated type stubs, and a schema-first skill', async () => {
        const packageJson: unknown = JSON.parse(
          await fs.readFile(path.join(projectPath, 'package.json'), 'utf8'),
        );

        expect(packageJson).toMatchObject({
          scripts: {
            build:
              'prisma contract emit && tsx src/app/scripts/generateApiTypes.ts && tsc',
            'generate:api': 'tsx src/app/scripts/generateApiTypes.ts',
          },
        });
        expect(
          (packageJson as { dependencies: Record<string, string> })
            .dependencies,
        ).toMatchObject({
          '@inversifyjs/open-api-types': expect.any(String) as string,
        });
        expect(
          (packageJson as { devDependencies: Record<string, string> })
            .devDependencies,
        ).toMatchObject({
          '@inversifyjs/open-api-2-typescript': expect.any(String) as string,
          tsx: expect.any(String) as string,
        });

        const generateApiTypesSource: string = await fs.readFile(
          path.join(projectPath, 'src/app/scripts/generateApiTypes.ts'),
          'utf8',
        );
        const generatedApiTypesSource: string = await fs.readFile(
          path.join(projectPath, 'src/generated/api/index.ts'),
          'utf8',
        );
        const provideOpenApiSource: string = await fs.readFile(
          path.join(projectPath, 'src/app/scripts/provideOpenApi.ts'),
          'utf8',
        );
        const statusControllerSource: string = await fs.readFile(
          path.join(
            projectPath,
            'src/status/api/controllers/StatusController.ts',
          ),
          'utf8',
        );
        const todoControllerSource: string = await fs.readFile(
          path.join(projectPath, 'src/todo/api/controllers/TodoController.ts'),
          'utf8',
        );
        const todoBuilderSource: string = await fs.readFile(
          path.join(
            projectPath,
            'src/todo/api/builders/TodoV1FromTodoBuilder.ts',
          ),
          'utf8',
        );
        const skillContents: string = await fs.readFile(
          path.join(projectPath, '.agents/skills/add-resource/SKILL.md'),
          'utf8',
        );
        const claudeSkillContents: string = await fs.readFile(
          path.join(projectPath, '.claude/skills/add-resource/SKILL.md'),
          'utf8',
        );
        const pnpmWorkspaceContents: string = await fs.readFile(
          path.join(projectPath, 'pnpm-workspace.yaml'),
          'utf8',
        );

        expect(generateApiTypesSource).toContain(
          "from '@inversifyjs/open-api-2-typescript/v3Dot2'",
        );
        expect(generateApiTypesSource).toContain(
          'transformOpenApiToTypeScript',
        );
        expect(generateApiTypesSource).toContain("'oxfmt'");
        expect(generateApiTypesSource).not.toContain('prettier');
        expect(generateApiTypesSource).toContain('new Container()');
        expect(generateApiTypesSource).toContain('provideOpenApi(container)');
        expect(generateApiTypesSource).not.toContain('initializeContainer');
        expect(generatedApiTypesSource).toContain('export type TodoV1 = {');
        expect(generatedApiTypesSource).toContain('export type Root =');
        expect(generatedApiTypesSource).toContain('UpdateTodoV1RequestBody');
        expect(generatedApiTypesSource).not.toContain('any');
        expect(provideOpenApiSource).toContain('TodoV1: todoSchemaV1');
        expect(provideOpenApiSource).toContain(
          "from '../../todo/api/models/TodoSchemaV1.js'",
        );
        expect(statusControllerSource).toContain(
          "$ref: '#/components/schemas/StatusV1'",
        );
        expect(todoControllerSource).toContain(
          "$ref: '#/components/schemas/TodoV1'",
        );
        expect(todoControllerSource).toContain(
          "from '../../../generated/api/index.js'",
        );
        expect(todoBuilderSource).toContain('toISOString()');
        expect(skillContents).toBe(claudeSkillContents);
        expect(skillContents).toContain('This app is schema first.');
        expect(skillContents).toContain(
          'Domain models must be interfaces, not classes.',
        );
        expect(skillContents).toContain('Do not alias it to `any`');
        expect(skillContents).toContain('src/generated/api/index.ts');
        expect(skillContents).not.toContain(
          'Add request and response API models with the OpenAPI 3.2 schema decorators',
        );
        expect(pnpmWorkspaceContents).toContain('esbuild: true');

        await expect(
          fs.readFile(
            path.join(projectPath, 'src/todo/api/models/TodoSchemaV1.ts'),
            'utf8',
          ),
        ).resolves.toContain(
          'export const todoSchemaV1: OpenApi3Dot2SchemaObject',
        );
        await expect(
          fs.access(path.join(projectPath, 'src/todo/api/models/TodoV1.ts')),
        ).rejects.toMatchObject({
          code: 'ENOENT',
        });
        await expect(
          fs.access(
            path.join(projectPath, 'src/status/api/models/StatusV1.ts'),
          ),
        ).rejects.toMatchObject({
          code: 'ENOENT',
        });
      });
    });
  });
});
