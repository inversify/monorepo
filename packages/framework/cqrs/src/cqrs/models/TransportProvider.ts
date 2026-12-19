import type { Container } from 'inversify';

import { type HandlerConfig } from './HandlerConfig.js';
import { type MessageRouteConfig } from './MessageRouteConfig.js';
import { type TransportProviderConfig } from './TransportProviderConfig.js';

export interface TransportProvider<TParams> {
  getConfigList(): Iterable<TransportProviderConfig<TParams>>;
  getIdentifier(): string | symbol;
  /**
   * `configList` holds the routes declared by handlers, and
   * `messageRouteConfigList` the routes declared by `@Command` and `@Event`.
   * Both are sent through. A message route has no handler, so a transport
   * never receives messages for it. A destination declared by both is sent to
   * once: see `TransportProviderConfig.params`.
   */
  initialize(
    container: Container,
    configList: Iterable<HandlerConfig>,
    messageRouteConfigList: Iterable<MessageRouteConfig>,
  ): Promise<void>;
  send(message: object, params: TParams): Promise<void>;
}
