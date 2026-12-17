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

export class SyncTransportProvider implements TransportProvider<undefined> {
  readonly #messageHandlerRouter: MessageHandlerRouter;
  #container: Container | undefined;
  #initialized: boolean;

  constructor() {
    this.#messageHandlerRouter = new MessageHandlerRouter();
    this.#container = undefined;
    this.#initialized = false;
  }

  public getConfigList(): Iterable<TransportProviderConfig<undefined>> {
    const configList: TransportProviderConfig<undefined>[] = [];

    for (const type of this.#messageHandlerRouter.getRegisteredTypes()) {
      configList.push({
        params: undefined,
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

  /**
   * Starts every handler of the message at once, so a slow handler does not
   * delay the others. Once all of them settled, a failure is thrown as is, or
   * as an AggregateError, in registration order, when several handlers
   * failed.
   */
  public async send(message: object, _params: undefined): Promise<void> {
    const container: Container | undefined = this.#container;

    if (container === undefined) {
      throw new Error('Sync transport is not initialized');
    }

    const serviceIdentifierList: ServiceIdentifier[] | undefined =
      this.#messageHandlerRouter.route(message);

    if (serviceIdentifierList === undefined) {
      throw new Error(
        `No handler found for message ${message.constructor.name}`,
      );
    }

    const results: PromiseSettledResult<void>[] = await Promise.allSettled(
      serviceIdentifierList.map(
        async (serviceIdentifier: ServiceIdentifier): Promise<void> =>
          this.#runHandler(container, serviceIdentifier, message),
      ),
    );

    const errors: unknown[] = results
      .filter(
        (result: PromiseSettledResult<void>): result is PromiseRejectedResult =>
          result.status === 'rejected',
      )
      .map((result: PromiseRejectedResult): unknown => result.reason);

    if (errors.length === 1) {
      throw errors[0];
    }

    if (errors.length > 1) {
      throw new AggregateError(
        errors,
        `${String(errors.length)} handlers failed for message ${message.constructor.name}`,
      );
    }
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
