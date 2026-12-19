import { type ServiceIdentifier } from 'inversify';

import { type MessageRouteConfig } from './MessageRouteConfig.js';

/**
 * A handler routed to a transport. The message is a command or an event:
 * transports handle both alike. The transport may receive messages for the
 * handler through the route. Where messages are sent is told apart, by
 * `MessageRouteConfig`.
 */
export interface HandlerConfig extends MessageRouteConfig {
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  handler: Function;
  serviceIdentifier: ServiceIdentifier | undefined;
}
