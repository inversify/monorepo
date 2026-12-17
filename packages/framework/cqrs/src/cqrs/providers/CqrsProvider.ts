import { isPromise } from '@inversifyjs/common';
import { ConsoleLogger, type Logger } from '@inversifyjs/logger';
import { getOwnReflectMetadata } from '@inversifyjs/reflect-metadata-utils';
import { type Container, type ServiceIdentifier } from 'inversify';

import { commandHandlerMetadataReflectKey } from '../../reflectMetadata/data/commandHandlerMetadataReflectKey.js';
import { commandMetadataReflectKey } from '../../reflectMetadata/data/commandMetadataReflectKey.js';
import { eventHandlerMetadataReflectKey } from '../../reflectMetadata/data/eventHandlerMetadataReflectKey.js';
import { eventMetadataReflectKey } from '../../reflectMetadata/data/eventMetadataReflectKey.js';
import { queryHandlerMetadataReflectKey } from '../../reflectMetadata/data/queryHandlerMetadataReflectKey.js';
import { queryMetadataReflectKey } from '../../reflectMetadata/data/queryMetadataReflectKey.js';
import { isCqrsHandler } from '../calculations/isCqrsHandler.js';
import { readServiceIdentifier } from '../calculations/readServiceIdentifier.js';
import { type CommandBus } from '../models/CommandBus.js';
import { type CommandHandlerMetadata } from '../models/CommandHandlerMetadata.js';
import { type CommandMetadata } from '../models/CommandMetadata.js';
import { type CqrsProviderOptions } from '../models/CqrsProviderOptions.js';
import { type EventBus } from '../models/EventBus.js';
import { type EventHandlerMetadata } from '../models/EventHandlerMetadata.js';
import { type EventMetadata } from '../models/EventMetadata.js';
import { type HandlerConfig } from '../models/HandlerConfig.js';
import { type QueryBus } from '../models/QueryBus.js';
import { type QueryHandlerMetadata } from '../models/QueryHandlerMetadata.js';
import { type QueryMetadata } from '../models/QueryMetadata.js';
import { type TransportDeclaration } from '../models/TransportDeclaration.js';
import { type TransportProvider } from '../models/TransportProvider.js';
import { QueryHandlerRouter } from '../routers/QueryHandlerRouter.js';
import {
  SyncTransportProvider,
  syncTransportIdentifier,
} from '../transports/SyncTransportProvider.js';

// oxlint-disable-next-line typescript/no-unsafe-function-type
type MessageType = Function;

// oxlint-disable-next-line typescript/no-explicit-any
type TransportAndParams = [TransportProvider<any>, unknown];

type MessageKind = 'command' | 'event';

interface MessageHandlerEntry {
  readonly handler: MessageType;
  readonly message: MessageType;
  readonly serviceIdentifier: ServiceIdentifier | undefined;
  readonly transports: Iterable<TransportDeclaration>;
}

/**
 * Where messages of one kind (commands or events) are sent.
 */
interface MessageRoutes {
  readonly identifierToType: Map<string | symbol, MessageType>;
  readonly metadataReflectKey: string | symbol;
  readonly typeToTransportAndParams: Map<MessageType, TransportAndParams[]>;
}

export class CqrsProvider {
  #commandBus: CommandBus | undefined;
  readonly #commandRoutes: MessageRoutes;
  #eventBus: EventBus | undefined;
  readonly #eventRoutes: MessageRoutes;
  readonly #logger: Logger | undefined;
  #queryBus: QueryBus | undefined;
  readonly #queryHandlerRouter: QueryHandlerRouter;
  // oxlint-disable-next-line typescript/no-explicit-any
  readonly #transportProviders: TransportProvider<any>[];
  #provided: boolean;

  constructor(
    // oxlint-disable-next-line typescript/no-explicit-any
    transportProviders: Iterable<TransportProvider<any>> = [],
    options: CqrsProviderOptions = {},
  ) {
    this.#commandBus = undefined;
    this.#commandRoutes = this.#buildEmptyRoutes(commandMetadataReflectKey);
    this.#eventBus = undefined;
    this.#eventRoutes = this.#buildEmptyRoutes(eventMetadataReflectKey);
    this.#logger = this.#buildLogger(options);
    this.#queryBus = undefined;
    this.#queryHandlerRouter = new QueryHandlerRouter();
    this.#provided = false;

    // oxlint-disable-next-line typescript/no-explicit-any
    const externalTransportProviders: TransportProvider<any>[] = [];

    for (const transportProvider of transportProviders) {
      if (transportProvider.getIdentifier() === syncTransportIdentifier) {
        throw new Error('SyncTransportProvider is created by CqrsProvider');
      }

      externalTransportProviders.push(transportProvider);
    }

    this.#transportProviders = [
      new SyncTransportProvider(),
      ...externalTransportProviders,
    ];
  }

  public getCommandBus(): CommandBus {
    if (this.#commandBus === undefined) {
      throw new Error(
        'Command bus not initialized. Ensure .provide() has been called first.',
      );
    }

    return this.#commandBus;
  }

  public getEventBus(): EventBus {
    if (this.#eventBus === undefined) {
      throw new Error(
        'Event bus not initialized. Ensure .provide() has been called first.',
      );
    }

    return this.#eventBus;
  }

  public getQueryBus(): QueryBus {
    if (this.#queryBus === undefined) {
      throw new Error(
        'Query bus not initialized. Ensure .provide() has been called first.',
      );
    }

    return this.#queryBus;
  }

  public async provide(container: Container): Promise<void> {
    if (this.#provided) {
      throw new Error('Cannot provide CQRS more than once');
    }

    const transportIdentifierToHandlerConfigsMap: Map<
      string | symbol,
      HandlerConfig[]
    > = this.#buildTransportIdentifierToHandlerConfigsMap();

    await this.#initializeTransportProviders(
      container,
      transportIdentifierToHandlerConfigsMap,
    );

    this.#fillTransportRoutes();
    this.#registerQueryHandlers();
    this.#commandBus = this.#buildCommandBus();
    this.#eventBus = this.#buildEventBus();
    this.#queryBus = this.#buildQueryBus(container);

    this.#provided = true;
  }

  #addHandlerConfigs(
    transportIdentifierToHandlerConfigsMap: Map<
      string | symbol,
      HandlerConfig[]
    >,
    kind: MessageKind,
    entry: MessageHandlerEntry,
  ): void {
    const routes: MessageRoutes = this.#getRoutes(kind);
    const otherKind: MessageKind = kind === 'command' ? 'event' : 'command';
    const otherRoutes: MessageRoutes = this.#getRoutes(otherKind);

    const identifier: string | symbol | undefined = getOwnReflectMetadata<
      CommandMetadata | EventMetadata
    >(entry.message, routes.metadataReflectKey)?.identifier;

    if (otherRoutes.typeToTransportAndParams.has(entry.message)) {
      throw new Error(
        `"${entry.message.name}" cannot be handled both as a command and as an event`,
      );
    }

    if (identifier !== undefined) {
      if (otherRoutes.identifierToType.has(identifier)) {
        throw new Error(
          `Identifier "${String(identifier)}" cannot be used both by a command and by an event`,
        );
      }

      if (!routes.identifierToType.has(identifier)) {
        routes.identifierToType.set(identifier, entry.message);
      }
    }

    if (!routes.typeToTransportAndParams.has(entry.message)) {
      routes.typeToTransportAndParams.set(entry.message, []);
    }

    for (const transport of entry.transports) {
      let handlerConfigs: HandlerConfig[] | undefined =
        transportIdentifierToHandlerConfigsMap.get(transport.identifier);

      if (handlerConfigs === undefined) {
        handlerConfigs = [];

        transportIdentifierToHandlerConfigsMap.set(
          transport.identifier,
          handlerConfigs,
        );
      }

      handlerConfigs.push({
        handler: entry.handler,
        message: {
          identifier,
          type: entry.message,
        },
        serviceIdentifier: entry.serviceIdentifier,
        transport,
      });
    }
  }

  #buildCommandBus(): CommandBus {
    return {
      send: async (command: object): Promise<void> => {
        const transportAndParamsList: TransportAndParams[] | undefined =
          this.#getTransportAndParamsList(command, this.#commandRoutes);

        if (transportAndParamsList === undefined) {
          throw new Error(
            `No transport provider found for command ${command.constructor.name}`,
          );
        }

        await Promise.all(
          transportAndParamsList.map(
            async ([transportProvider, params]: TransportAndParams) => {
              await transportProvider.send(command, params);
            },
          ),
        );
      },
    };
  }

  #buildEmptyRoutes(metadataReflectKey: string | symbol): MessageRoutes {
    return {
      identifierToType: new Map(),
      metadataReflectKey,
      typeToTransportAndParams: new Map(),
    };
  }

  #buildEventBus(): EventBus {
    return {
      send: (event: object): void => {
        const transportAndParamsList: TransportAndParams[] | undefined =
          this.#getTransportAndParamsList(event, this.#eventRoutes);

        if (transportAndParamsList === undefined) {
          this.#logEventError(
            (): string =>
              `No transport provider found for event ${event.constructor.name}`,
          );

          return;
        }

        for (const [transportProvider, params] of transportAndParamsList) {
          // send() returns before transports finish. A failure is logged so
          // it cannot escape send() or cancel the other transports.
          void this.#sendEvent(transportProvider, event, params);
        }
      },
    };
  }

  #buildLogger(options: CqrsProviderOptions): Logger | undefined {
    const loggerOption: boolean | Logger = options.logger ?? true;

    if (typeof loggerOption === 'boolean') {
      return loggerOption ? new ConsoleLogger() : undefined;
    }

    return loggerOption;
  }

  #buildQueryBus(container: Container): QueryBus {
    return {
      send: async <TResult = unknown>(query: object): Promise<TResult> => {
        const serviceIdentifier: ServiceIdentifier | undefined =
          this.#queryHandlerRouter.route(query);

        if (serviceIdentifier === undefined) {
          throw new Error(
            `No handler found for query ${query.constructor.name}`,
          );
        }

        const resolved: unknown = await container.getAsync(serviceIdentifier);

        if (!isCqrsHandler(resolved)) {
          throw new Error(
            `Handler for query ${query.constructor.name} does not implement handle`,
          );
        }

        const execution: unknown = resolved.handle(query);
        const result: unknown = isPromise(execution)
          ? await execution
          : execution;

        // The handler is registered against the query type, not against the
        // result type the caller asks for.
        return result as TResult;
      },
    };
  }

  #buildTransportIdentifierToHandlerConfigsMap(): Map<
    string | symbol,
    HandlerConfig[]
  > {
    const transportIdentifierToHandlerConfigsMap: Map<
      string | symbol,
      HandlerConfig[]
    > = new Map();

    const commandHandlerMetadataList: CommandHandlerMetadata[] | undefined =
      getOwnReflectMetadata<CommandHandlerMetadata[]>(
        Reflect,
        commandHandlerMetadataReflectKey,
      );

    for (const metadata of commandHandlerMetadataList ?? []) {
      this.#addHandlerConfigs(
        transportIdentifierToHandlerConfigsMap,
        'command',
        {
          handler: metadata.target,
          message: metadata.command,
          serviceIdentifier: metadata.serviceIdentifier,
          transports: metadata.transports,
        },
      );
    }

    const eventHandlerMetadataList: EventHandlerMetadata[] | undefined =
      getOwnReflectMetadata<EventHandlerMetadata[]>(
        Reflect,
        eventHandlerMetadataReflectKey,
      );

    for (const metadata of eventHandlerMetadataList ?? []) {
      this.#addHandlerConfigs(transportIdentifierToHandlerConfigsMap, 'event', {
        handler: metadata.target,
        message: metadata.event,
        serviceIdentifier: metadata.serviceIdentifier,
        transports: metadata.transports,
      });
    }

    return transportIdentifierToHandlerConfigsMap;
  }

  #describeError(error: unknown): string {
    if (error instanceof AggregateError) {
      return [
        error.message,
        ...error.errors.map(
          (innerError: unknown): string =>
            `- ${this.#describeError(innerError)}`,
        ),
      ].join('\n');
    }

    if (error instanceof Error) {
      return error.stack ?? error.message;
    }

    if (typeof error === 'string') {
      return error;
    }

    if (
      typeof error === 'number' ||
      typeof error === 'boolean' ||
      typeof error === 'bigint' ||
      typeof error === 'symbol' ||
      typeof error === 'function'
    ) {
      return error.toString();
    }

    if (error === undefined) {
      return 'undefined';
    }

    if (error === null) {
      return 'null';
    }

    try {
      return JSON.stringify(error);
    } catch (_serializationError: unknown) {
      return Object.prototype.toString.call(error);
    }
  }

  /**
   * Routes every message type a transport provider sends to the bus of its
   * kind.
   */
  #fillTransportRoutes(): void {
    for (const transportProvider of this.#transportProviders) {
      for (const config of transportProvider.getConfigList()) {
        for (const routes of this.#findRoutes(config.type)) {
          let transportAndParamsList: TransportAndParams[] | undefined =
            routes.typeToTransportAndParams.get(config.type);

          if (transportAndParamsList === undefined) {
            transportAndParamsList = [];

            routes.typeToTransportAndParams.set(
              config.type,
              transportAndParamsList,
            );
          }

          transportAndParamsList.push([transportProvider, config.params]);
        }
      }
    }
  }

  /**
   * A type with handlers belongs to the bus of its handlers. A type a
   * transport sends without local handlers belongs to the bus its decorator
   * names: `@Command` or `@Event`. With neither decorator, or both, both buses
   * send it.
   */
  #findRoutes(type: MessageType): MessageRoutes[] {
    if (this.#commandRoutes.typeToTransportAndParams.has(type)) {
      return [this.#commandRoutes];
    }

    if (this.#eventRoutes.typeToTransportAndParams.has(type)) {
      return [this.#eventRoutes];
    }

    const isCommand: boolean =
      getOwnReflectMetadata<CommandMetadata>(
        type,
        commandMetadataReflectKey,
      ) !== undefined;
    const isEvent: boolean =
      getOwnReflectMetadata<EventMetadata>(type, eventMetadataReflectKey) !==
      undefined;

    if (isCommand && !isEvent) {
      return [this.#commandRoutes];
    }

    if (isEvent && !isCommand) {
      return [this.#eventRoutes];
    }

    return [this.#commandRoutes, this.#eventRoutes];
  }

  #getRoutes(kind: MessageKind): MessageRoutes {
    return kind === 'command' ? this.#commandRoutes : this.#eventRoutes;
  }

  #getTransportAndParamsList(
    message: object,
    routes: MessageRoutes,
  ): TransportAndParams[] | undefined {
    const transportAndParamsList: TransportAndParams[] | undefined =
      this.#readTransportAndParamsList(routes, message.constructor);

    if (transportAndParamsList !== undefined) {
      return transportAndParamsList;
    }

    const identifier: string | symbol | undefined = getOwnReflectMetadata<
      CommandMetadata | EventMetadata
    >(message.constructor, routes.metadataReflectKey)?.identifier;

    if (identifier === undefined) {
      return undefined;
    }

    const mappedType: MessageType | undefined =
      routes.identifierToType.get(identifier);

    if (mappedType === undefined) {
      return undefined;
    }

    const mappedTransportAndParamsList: TransportAndParams[] | undefined =
      this.#readTransportAndParamsList(routes, mappedType);

    if (mappedTransportAndParamsList === undefined) {
      return undefined;
    }

    routes.typeToTransportAndParams.set(
      message.constructor,
      mappedTransportAndParamsList,
    );

    return mappedTransportAndParamsList;
  }

  async #initializeTransportProviders(
    container: Container,
    transportIdentifierToHandlerConfigsMap: Map<
      string | symbol,
      HandlerConfig[]
    >,
  ): Promise<void> {
    await Promise.all(
      this.#transportProviders.map(
        // oxlint-disable-next-line typescript/no-explicit-any
        async (transportProvider: TransportProvider<any>): Promise<void> => {
          const handlerConfigs: HandlerConfig[] =
            transportIdentifierToHandlerConfigsMap.get(
              transportProvider.getIdentifier(),
            ) ?? [];

          await transportProvider.initialize(container, handlerConfigs);
        },
      ),
    );
  }

  /**
   * A message type with handlers but no transport sending it has an empty
   * list: it is treated as having no route.
   */
  #readTransportAndParamsList(
    routes: MessageRoutes,
    type: MessageType,
  ): TransportAndParams[] | undefined {
    const transportAndParamsList: TransportAndParams[] | undefined =
      routes.typeToTransportAndParams.get(type);

    if (
      transportAndParamsList === undefined ||
      transportAndParamsList.length === 0
    ) {
      return undefined;
    }

    return transportAndParamsList;
  }

  #registerQueryHandlers(): void {
    const queryHandlerMetadataList: QueryHandlerMetadata[] | undefined =
      getOwnReflectMetadata<QueryHandlerMetadata[]>(
        Reflect,
        queryHandlerMetadataReflectKey,
      );

    if (queryHandlerMetadataList === undefined) {
      return;
    }

    for (const queryHandlerMetadata of queryHandlerMetadataList) {
      const queryMetadata: QueryMetadata | undefined =
        getOwnReflectMetadata<QueryMetadata>(
          queryHandlerMetadata.query,
          queryMetadataReflectKey,
        );

      const serviceIdentifier: ServiceIdentifier = readServiceIdentifier(
        queryHandlerMetadata.serviceIdentifier ?? queryHandlerMetadata.target,
      );

      this.#queryHandlerRouter.register({
        identifier: queryMetadata?.identifier,
        serviceIdentifier,
        type: queryHandlerMetadata.query,
      });
    }
  }

  /**
   * Event failures never escape the event bus, so a logger that throws is
   * ignored: it is the only place left to report the failure.
   */
  #logEventError(buildMessage: () => string): void {
    if (this.#logger === undefined) {
      return;
    }

    try {
      this.#logger.error(buildMessage());
    } catch (_loggerError: unknown) {
      // Nowhere left to report it.
    }
  }

  #reportEventFailure(
    event: object,
    // oxlint-disable-next-line typescript/no-explicit-any
    transportProvider: TransportProvider<any>,
    error: unknown,
  ): void {
    this.#logEventError(
      (): string =>
        `Event ${event.constructor.name} failed on transport "${this.#stringifyTransportIdentifier(transportProvider.getIdentifier())}": ${this.#describeError(error)}`,
    );
  }

  async #sendEvent(
    // oxlint-disable-next-line typescript/no-explicit-any
    transportProvider: TransportProvider<any>,
    event: object,
    params: unknown,
  ): Promise<void> {
    try {
      await transportProvider.send(event, params);
    } catch (error: unknown) {
      this.#reportEventFailure(event, transportProvider, error);
    }
  }

  #stringifyTransportIdentifier(identifier: string | symbol): string {
    return typeof identifier === 'symbol'
      ? (identifier.description ?? identifier.toString())
      : identifier;
  }
}
