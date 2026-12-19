import { type TransportDeclaration } from './TransportDeclaration.js';

/**
 * A destination a transport sends a message to. The message is a command or
 * an event: transports handle both alike. The route comes from the message's
 * `@Command` or `@Event` decorator or, when that decorator declares nothing for
 * the transport, from the message's handlers. Either way it has no handler:
 * the transport only sends through it.
 */
export interface MessageRouteConfig {
  message: {
    identifier: string | symbol | undefined;
    // oxlint-disable-next-line typescript/no-unsafe-function-type
    type: Function;
  };
  transport: TransportDeclaration;
}
