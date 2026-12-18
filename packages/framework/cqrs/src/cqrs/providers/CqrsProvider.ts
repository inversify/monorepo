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
import { type TransportProviderConfig } from '../models/TransportProviderConfig.js';
import { QueryHandlerRouter } from '../routers/QueryHandlerRouter.js';
import { SyncCommandTransportProvider } from '../transports/SyncCommandTransportProvider.js';
import { SyncEventTransportProvider } from '../transports/SyncEventTransportProvider.js';
import { syncTransportIdentifier } from '../transports/SyncTransportProvider.js';

// oxlint-disable-next-line typescript/no-unsafe-function-type
type MessageType = Function;

// oxlint-disable-next-line typescript/no-explicit-any
type TransportAndParams = [TransportProvider<any>, unknown];

type MessageKind = 'command' | 'event';

type HandlerConfigsByTransport = Map<string | symbol, HandlerConfig[]>;

// Most AggregateError entries one log line expands, nested ones included.
const MAX_DESCRIBED_ERROR_ENTRIES: number = 100;

interface ErrorDescriptionContext {
  // The errors being expanded: only these are cycles.
  readonly ancestors: Set<AggregateError>;
  remainingEntries: number;
}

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
  // Types declaring each identifier, in declaration order.
  readonly identifierToTypes: Map<string | symbol, MessageType[]>;
  readonly metadataReflectKey: string | symbol;
  readonly typeToTransportAndParams: Map<MessageType, TransportAndParams[]>;
}

export class CqrsProvider {
  #commandBus: CommandBus | undefined;
  readonly #commandRoutes: MessageRoutes;
  #eventBus: EventBus | undefined;
  readonly #eventRoutes: MessageRoutes;
  // The kind of every type with local handlers.
  readonly #handlerKinds: Map<MessageType, MessageKind>;
  readonly #logger: Logger | undefined;
  #queryBus: QueryBus | undefined;
  readonly #queryHandlerRouter: QueryHandlerRouter;
  readonly #syncCommandTransportProvider: SyncCommandTransportProvider;
  readonly #syncEventTransportProvider: SyncEventTransportProvider;
  // oxlint-disable-next-line typescript/no-explicit-any
  readonly #externalTransportProviders: TransportProvider<any>[];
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
    this.#handlerKinds = new Map();
    this.#logger = this.#buildLogger(options);
    this.#queryBus = undefined;
    this.#queryHandlerRouter = new QueryHandlerRouter();
    this.#syncCommandTransportProvider = new SyncCommandTransportProvider();
    this.#syncEventTransportProvider = new SyncEventTransportProvider(
      (event: object, error: unknown): void => {
        this.#reportEventFailure(event, syncTransportIdentifier, error);
      },
    );
    this.#provided = false;

    // oxlint-disable-next-line typescript/no-explicit-any
    const externalTransportProviders: TransportProvider<any>[] = [];

    for (const transportProvider of transportProviders) {
      if (transportProvider.getIdentifier() === syncTransportIdentifier) {
        throw new Error('SyncTransportProvider is created by CqrsProvider');
      }

      externalTransportProviders.push(transportProvider);
    }

    this.#externalTransportProviders = externalTransportProviders;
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

    const handlerConfigs: Record<MessageKind, HandlerConfigsByTransport> =
      this.#buildHandlerConfigs();

    await this.#initializeTransportProviders(container, handlerConfigs);

    this.#fillTransportRoutes();
    this.#mergeIdentifierRoutes(this.#commandRoutes);
    this.#mergeIdentifierRoutes(this.#eventRoutes);
    this.#registerQueryHandlers();
    this.#commandBus = this.#buildCommandBus();
    this.#eventBus = this.#buildEventBus();
    this.#queryBus = this.#buildQueryBus(container);

    this.#provided = true;
  }

  #addHandlerConfigs(
    transportIdentifierToHandlerConfigsMap: HandlerConfigsByTransport,
    kind: MessageKind,
    entry: MessageHandlerEntry,
  ): void {
    const routes: MessageRoutes = this.#getRoutes(kind);
    const otherKind: MessageKind = kind === 'command' ? 'event' : 'command';
    const otherRoutes: MessageRoutes = this.#getRoutes(otherKind);

    const identifier: string | symbol | undefined = getOwnReflectMetadata<
      CommandMetadata | EventMetadata
    >(entry.message, routes.metadataReflectKey)?.identifier;

    if (this.#handlerKinds.get(entry.message) === otherKind) {
      throw new Error(
        `"${entry.message.name}" cannot be handled both as a command and as an event`,
      );
    }

    this.#handlerKinds.set(entry.message, kind);

    if (identifier !== undefined) {
      if (otherRoutes.identifierToTypes.has(identifier)) {
        throw new Error(
          `Identifier "${String(identifier)}" cannot be used both by a command and by an event`,
        );
      }
    }

    this.#addIdentifierType(routes, identifier, entry.message);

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
      identifierToTypes: new Map(),
      metadataReflectKey,
      typeToTransportAndParams: new Map(),
    };
  }

  #buildEventBus(): EventBus {
    return {
      send: (event: object): void => {
        let transportAndParamsList: TransportAndParams[] | undefined;

        try {
          transportAndParamsList = this.#getTransportAndParamsList(
            event,
            this.#eventRoutes,
          );
        } catch (error: unknown) {
          // The event itself may be what broke the lookup, so it is not read
          // again here.
          this.#logEventError(
            (): string =>
              `Failed to route an event: ${this.#describeError(error)}`,
          );

          return;
        }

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

  /**
   * Handler configs of each bus, by transport identifier. The sync transport
   * of each bus receives the configs of that bus only, and every other
   * transport receives both.
   */
  #buildHandlerConfigs(): Record<MessageKind, HandlerConfigsByTransport> {
    const handlerConfigs: Record<MessageKind, HandlerConfigsByTransport> = {
      command: new Map(),
      event: new Map(),
    };

    const commandHandlerMetadataList: CommandHandlerMetadata[] | undefined =
      getOwnReflectMetadata<CommandHandlerMetadata[]>(
        Reflect,
        commandHandlerMetadataReflectKey,
      );

    for (const metadata of commandHandlerMetadataList ?? []) {
      this.#addHandlerConfigs(handlerConfigs.command, 'command', {
        handler: metadata.target,
        message: metadata.command,
        serviceIdentifier: metadata.serviceIdentifier,
        transports: metadata.transports,
      });
    }

    const eventHandlerMetadataList: EventHandlerMetadata[] | undefined =
      getOwnReflectMetadata<EventHandlerMetadata[]>(
        Reflect,
        eventHandlerMetadataReflectKey,
      );

    for (const metadata of eventHandlerMetadataList ?? []) {
      this.#addHandlerConfigs(handlerConfigs.event, 'event', {
        handler: metadata.target,
        message: metadata.event,
        serviceIdentifier: metadata.serviceIdentifier,
        transports: metadata.transports,
      });
    }

    return handlerConfigs;
  }

  #describeError(
    error: unknown,
    context: ErrorDescriptionContext = {
      ancestors: new Set(),
      remainingEntries: MAX_DESCRIBED_ERROR_ENTRIES,
    },
  ): string {
    if (error instanceof AggregateError) {
      return this.#describeAggregateError(error, context);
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
   * Only an error containing itself is cut as `[Circular]`. An error listed
   * twice is expanded twice, so a shared error graph could expand
   * exponentially: entries past the budget are counted, not expanded.
   */
  #describeAggregateError(
    error: AggregateError,
    context: ErrorDescriptionContext,
  ): string {
    if (context.ancestors.has(error)) {
      return '[Circular]';
    }

    context.ancestors.add(error);

    try {
      const innerErrors: unknown[] = Array.from(error.errors);
      const lines: string[] = [error.message];

      for (const [index, innerError] of innerErrors.entries()) {
        if (context.remainingEntries === 0) {
          lines.push(
            `- ... ${String(innerErrors.length - index)} more not shown`,
          );

          break;
        }

        --context.remainingEntries;

        lines.push(`- ${this.#describeError(innerError, context)}`);
      }

      return lines.join('\n');
    } catch (_formatError: unknown) {
      return error.stack ?? error.message;
    } finally {
      context.ancestors.delete(error);
    }
  }

  #addTransportRoute(
    routes: MessageRoutes,
    // oxlint-disable-next-line typescript/no-explicit-any
    transportProvider: TransportProvider<any>,
    config: TransportProviderConfig<unknown>,
  ): void {
    let transportAndParamsList: TransportAndParams[] | undefined =
      routes.typeToTransportAndParams.get(config.type);

    if (transportAndParamsList === undefined) {
      transportAndParamsList = [];

      routes.typeToTransportAndParams.set(config.type, transportAndParamsList);
    }

    transportAndParamsList.push([transportProvider, config.params]);
  }

  /**
   * Routes every message type a transport provider sends to the bus of its
   * kind. Each sync transport serves its own bus.
   */
  #fillTransportRoutes(): void {
    for (const config of this.#syncCommandTransportProvider.getConfigList()) {
      this.#addTransportRoute(
        this.#commandRoutes,
        this.#syncCommandTransportProvider,
        config,
      );
    }

    for (const config of this.#syncEventTransportProvider.getConfigList()) {
      this.#addTransportRoute(
        this.#eventRoutes,
        this.#syncEventTransportProvider,
        config,
      );
    }

    for (const transportProvider of this.#externalTransportProviders) {
      for (const config of transportProvider.getConfigList()) {
        for (const routes of this.#findRoutes(config.type)) {
          this.#addTransportRoute(routes, transportProvider, config);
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
    const handlerKind: MessageKind | undefined = this.#handlerKinds.get(type);

    if (handlerKind !== undefined) {
      return [this.#getRoutes(handlerKind)];
    }

    const commandMetadata: CommandMetadata | undefined =
      getOwnReflectMetadata<CommandMetadata>(type, commandMetadataReflectKey);
    const eventMetadata: EventMetadata | undefined =
      getOwnReflectMetadata<EventMetadata>(type, eventMetadataReflectKey);

    // A type sent without local handlers is still the message its
    // identifier names.
    this.#addIdentifierType(
      this.#commandRoutes,
      commandMetadata?.identifier,
      type,
    );
    this.#addIdentifierType(this.#eventRoutes, eventMetadata?.identifier, type);

    if (commandMetadata !== undefined && eventMetadata === undefined) {
      return [this.#commandRoutes];
    }

    if (eventMetadata !== undefined && commandMetadata === undefined) {
      return [this.#eventRoutes];
    }

    return [this.#commandRoutes, this.#eventRoutes];
  }

  #addIdentifierType(
    routes: MessageRoutes,
    identifier: string | symbol | undefined,
    type: MessageType,
  ): void {
    if (identifier === undefined) {
      return;
    }

    let types: MessageType[] | undefined =
      routes.identifierToTypes.get(identifier);

    if (types === undefined) {
      types = [];

      routes.identifierToTypes.set(identifier, types);
    }

    if (!types.includes(type)) {
      types.push(type);
    }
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

    // Types declaring an identifier share one merged list, so any of them
    // answers for an alias.
    const mappedType: MessageType | undefined =
      routes.identifierToTypes.get(identifier)?.[0];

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

  /**
   * An identifier names one message: every type declaring it is sent to the
   * destinations of all of them, once per destination. Types sharing a
   * destination share its params.
   */
  #mergeIdentifierRoutes(routes: MessageRoutes): void {
    for (const types of routes.identifierToTypes.values()) {
      const mergedTransportAndParamsList: TransportAndParams[] = [];

      for (const type of types) {
        for (const transportAndParams of routes.typeToTransportAndParams.get(
          type,
        ) ?? []) {
          if (
            !mergedTransportAndParamsList.some(
              ([transportProvider, params]: TransportAndParams): boolean =>
                transportProvider === transportAndParams[0] &&
                Object.is(params, transportAndParams[1]),
            )
          ) {
            mergedTransportAndParamsList.push(transportAndParams);
          }
        }
      }

      for (const type of types) {
        routes.typeToTransportAndParams.set(type, mergedTransportAndParamsList);
      }
    }
  }

  async #initializeTransportProviders(
    container: Container,
    handlerConfigs: Record<MessageKind, HandlerConfigsByTransport>,
  ): Promise<void> {
    await Promise.all([
      this.#syncCommandTransportProvider.initialize(
        container,
        handlerConfigs.command.get(syncTransportIdentifier) ?? [],
      ),
      this.#syncEventTransportProvider.initialize(
        container,
        handlerConfigs.event.get(syncTransportIdentifier) ?? [],
      ),
      ...this.#externalTransportProviders.map(
        // oxlint-disable-next-line typescript/no-explicit-any
        async (transportProvider: TransportProvider<any>): Promise<void> => {
          const identifier: string | symbol = transportProvider.getIdentifier();

          await transportProvider.initialize(container, [
            ...(handlerConfigs.command.get(identifier) ?? []),
            ...(handlerConfigs.event.get(identifier) ?? []),
          ]);
        },
      ),
    ]);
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
      // A logger may be async despite its type: its rejection is dropped too.
      const logError: (message: string) => unknown = this.#logger.error.bind(
        this.#logger,
      );
      const result: unknown = logError(buildMessage());

      if (isPromise(result)) {
        result.catch((): void => {
          // Nowhere left to report it.
        });
      }
    } catch (_loggerError: unknown) {
      // Nowhere left to report it.
    }
  }

  #reportEventFailure(
    event: object,
    transportIdentifier: string | symbol,
    error: unknown,
  ): void {
    this.#logEventError(
      (): string =>
        `Event ${event.constructor.name} failed on transport "${this.#stringifyTransportIdentifier(transportIdentifier)}": ${this.#describeError(error)}`,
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
      this.#reportEventFailure(event, transportProvider.getIdentifier(), error);
    }
  }

  #stringifyTransportIdentifier(identifier: string | symbol): string {
    return typeof identifier === 'symbol'
      ? (identifier.description ?? identifier.toString())
      : identifier;
  }
}
