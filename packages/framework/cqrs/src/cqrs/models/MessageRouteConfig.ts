import { type TransportDeclaration } from './TransportDeclaration.js';

/**
 * A message routed to a transport by its `@Command` or `@Event` decorator. The
 * message is a command or an event: transports handle both alike. The route
 * has no handler, so the transport only sends through it and never receives
 * from it.
 */
export interface MessageRouteConfig {
  message: {
    identifier: string | symbol | undefined;
    // oxlint-disable-next-line typescript/no-unsafe-function-type
    type: Function;
  };
  transport: TransportDeclaration;
}
