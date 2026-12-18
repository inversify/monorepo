import { type ServiceIdentifier } from 'inversify';

import { type TransportDeclaration } from './TransportDeclaration.js';

/**
 * A handler routed to a transport. The message is a command or an event:
 * transports handle both alike.
 */
export interface HandlerConfig {
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  handler: Function;
  message: {
    identifier: string | symbol | undefined;
    // oxlint-disable-next-line typescript/no-unsafe-function-type
    type: Function;
  };
  serviceIdentifier: ServiceIdentifier | undefined;
  transport: TransportDeclaration;
}
