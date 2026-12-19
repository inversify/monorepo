import { type TransportDeclaration } from './TransportDeclaration.js';

/**
 * The transports a `@Command` or `@Event` decorator declares on its message.
 */
export interface MessageRouteMetadata {
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  message: Function;
  transports: TransportDeclaration[];
}
