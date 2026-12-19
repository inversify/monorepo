import type { Container } from 'inversify';

import { type HandlerConfig } from './HandlerConfig.js';
import { type MessageRouteConfig } from './MessageRouteConfig.js';
import { type TransportProviderConfig } from './TransportProviderConfig.js';

export interface TransportProvider<TParams> {
  getConfigList(): Iterable<TransportProviderConfig<TParams>>;
  getIdentifier(): string | symbol;
  /**
   * `configList` holds the handlers on this transport: the routes it may
   * receive messages from. `messageRouteConfigList` holds the routes it sends
   * messages through. A message is sent where its `@Command` or `@Event`
   * declares it for this transport, and otherwise where its handlers declare
   * it, so the route a handler receives from need not be where the message is
   * sent. Return one `params` value per destination from `getConfigList()`:
   * see `TransportProviderConfig.params`.
   */
  initialize(
    container: Container,
    configList: Iterable<HandlerConfig>,
    messageRouteConfigList: Iterable<MessageRouteConfig>,
  ): Promise<void>;
  send(message: object, params: TParams): Promise<void>;
}
