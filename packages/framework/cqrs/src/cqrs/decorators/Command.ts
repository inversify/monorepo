import {
  buildArrayMetadataWithElement,
  buildEmptyArrayMetadata,
  getOwnReflectMetadata,
  setReflectMetadata,
  updateOwnReflectMetadata,
} from '@inversifyjs/reflect-metadata-utils';

import { commandMetadataReflectKey } from '../../reflectMetadata/data/commandMetadataReflectKey.js';
import { commandRouteMetadataReflectKey } from '../../reflectMetadata/data/commandRouteMetadataReflectKey.js';
import { type CommandMetadata } from '../models/CommandMetadata.js';
import { type MessageRouteMetadata } from '../models/MessageRouteMetadata.js';
import { type TransportDeclaration } from '../models/TransportDeclaration.js';

export interface CommandOptions {
  identifier?: string | symbol;
  /**
   * Transports the command is sent through, whether or not this process
   * handles it. They only route sends: a transport never receives messages
   * for them. No transport by default. A `SyncTransportDeclaration` adds
   * nothing here, since in-process handlers are declared by `@CommandHandler`.
   */
  transports?: TransportDeclaration[];
}

export function Command(options: CommandOptions): ClassDecorator {
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  return (target: Function) => {
    if (
      getOwnReflectMetadata(target, commandMetadataReflectKey) !== undefined
    ) {
      throw new Error(`Command already defined on target "${target.name}".`);
    }

    const metadata: CommandMetadata = {
      identifier: options.identifier,
    };

    setReflectMetadata(target, commandMetadataReflectKey, metadata);

    if (options.transports !== undefined && options.transports.length > 0) {
      const routeMetadata: MessageRouteMetadata = {
        message: target,
        transports: options.transports,
      };

      updateOwnReflectMetadata(
        Reflect,
        commandRouteMetadataReflectKey,
        buildEmptyArrayMetadata,
        buildArrayMetadataWithElement(routeMetadata),
      );
    }
  };
}
