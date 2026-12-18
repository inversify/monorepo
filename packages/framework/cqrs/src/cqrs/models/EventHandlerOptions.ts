import { type ServiceIdentifier } from 'inversify';

import { type TransportDeclaration } from './TransportDeclaration.js';

export interface EventHandlerOptions {
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  event: Function;
  serviceIdentifier?: ServiceIdentifier;
  /**
   * Transports the event is sent through. Defaults to the sync transport.
   */
  transports?: TransportDeclaration[];
}
