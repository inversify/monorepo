import { isPromise } from '@inversifyjs/common';
import { type Container, type ServiceIdentifier } from 'inversify';

import {
  type CqrsHandler,
  isCqrsHandler,
} from '../calculations/isCqrsHandler.js';
import { readServiceIdentifier } from '../calculations/readServiceIdentifier.js';
import { type HandlerConfig } from '../models/HandlerConfig.js';
import { type TransportProvider } from '../models/TransportProvider.js';
import { type TransportProviderConfig } from '../models/TransportProviderConfig.js';
import { MessageHandlerRouter } from '../routers/MessageHandlerRouter.js';

export const syncTransportIdentifier: symbol = Symbol.for(
  '@inversifyjs/cqrs/syncTransportIdentifier',
);

/**
 * The handler group to run: the first registered type of the group. Types
 * sharing an identifier share one group, so they share these params.
 */
// oxlint-disable-next-line typescript/no-unsafe-function-type
export type SyncTransportParams = Function;

/**
 * Runs handlers in-process. Subclasses decide what `send()` does with the
 * handlers' outcomes.
 */
export abstract class SyncTransportProvider implements TransportProvider<SyncTransportParams> {
  readonly #messageHandlerRouter: MessageHandlerRouter;
  #container: Container | undefined;
  #initialized: boolean;

  constructor() {
    this.#messageHandlerRouter = new MessageHandlerRouter();
    this.#container = undefined;
    this.#initialized = false;
  }

  public getConfigList(): Iterable<
    TransportProviderConfig<SyncTransportParams>
  > {
    const configList: TransportProviderConfig<SyncTransportParams>[] = [];
    const groupTypes: Map<ServiceIdentifier[], SyncTransportParams> = new Map();

    for (const type of this.#messageHandlerRouter.getRegisteredTypes()) {
      const group: ServiceIdentifier[] | undefined =
        this.#messageHandlerRouter.routeType(type);

      let groupType: SyncTransportParams | undefined =
        group === undefined ? undefined : groupTypes.get(group);

      if (groupType === undefined) {
        groupType = type;

        if (group !== undefined) {
          groupTypes.set(group, groupType);
        }
      }

      configList.push({
        params: groupType,
        type,
      });
    }

    return configList;
  }

  public getIdentifier(): string | symbol {
    return syncTransportIdentifier;
  }

  public async initialize(
    container: Container,
    configList: Iterable<HandlerConfig>,
  ): Promise<void> {
    if (this.#initialized) {
      throw new Error('Sync transport is already initialized');
    }

    this.#container = container;

    for (const config of configList) {
      this.#registerHandler(config);
    }

    this.#initialized = true;
  }

  public abstract send(
    message: object,
    type: SyncTransportParams,
  ): Promise<void>;

  /**
   * Starts every handler of the message at once, so a slow handler does not
   * delay the others. Returns one promise per handler, in registration order.
   */
  protected _startHandlers(
    message: object,
    type: SyncTransportParams,
  ): Promise<void>[] {
    const container: Container | undefined = this.#container;

    if (container === undefined) {
      throw new Error('Sync transport is not initialized');
    }

    const serviceIdentifierList: ServiceIdentifier[] | undefined =
      this.#messageHandlerRouter.routeType(type);

    if (serviceIdentifierList === undefined) {
      throw new Error(
        `No handler found for message ${message.constructor.name}`,
      );
    }

    return serviceIdentifierList.map(
      async (serviceIdentifier: ServiceIdentifier): Promise<void> =>
        this.#runHandler(container, serviceIdentifier, message),
    );
  }

  async #awaitHandler(handler: CqrsHandler, message: object): Promise<void> {
    const execution: unknown = handler.handle(message);

    if (isPromise(execution)) {
      await execution;
    }
  }

  #registerHandler(config: HandlerConfig): void {
    const serviceIdentifier: ServiceIdentifier = readServiceIdentifier(
      config.serviceIdentifier ?? config.handler,
    );

    this.#messageHandlerRouter.register({
      identifier: config.message.identifier,
      serviceIdentifier,
      type: config.message.type,
    });
  }

  async #runHandler(
    container: Container,
    serviceIdentifier: ServiceIdentifier,
    message: object,
  ): Promise<void> {
    const resolved: unknown = await container.getAsync(serviceIdentifier);

    if (!isCqrsHandler(resolved)) {
      throw new Error(
        `Handler for message ${message.constructor.name} does not implement handle`,
      );
    }

    await this.#awaitHandler(resolved, message);
  }
}
