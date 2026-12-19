import {
  buildArrayMetadataWithElement,
  buildEmptyArrayMetadata,
  getOwnReflectMetadata,
  setReflectMetadata,
  updateOwnReflectMetadata,
} from '@inversifyjs/reflect-metadata-utils';

import { eventMetadataReflectKey } from '../../reflectMetadata/data/eventMetadataReflectKey.js';
import { eventRouteMetadataReflectKey } from '../../reflectMetadata/data/eventRouteMetadataReflectKey.js';
import { type EventMetadata } from '../models/EventMetadata.js';
import { type MessageRouteMetadata } from '../models/MessageRouteMetadata.js';
import { type TransportDeclaration } from '../models/TransportDeclaration.js';

export interface EventOptions {
  identifier?: string | symbol;
  /**
   * Where the event is sent, whether or not this process handles it. For
   * each transport declared here, the event is sent to these destinations
   * only, and what its `@EventHandler` declarations give that transport is only
   * received from. Unlike `@EventHandler`, there is no default. These declarations never make a transport receive.
   * A `SyncTransportDeclaration` adds nothing here: in-process handlers are
   * declared by `@EventHandler`.
   */
  transports?: TransportDeclaration[];
}

export function Event(options: EventOptions): ClassDecorator {
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  return (target: Function) => {
    if (getOwnReflectMetadata(target, eventMetadataReflectKey) !== undefined) {
      throw new Error(`Event already defined on target "${target.name}".`);
    }

    const metadata: EventMetadata = {
      identifier: options.identifier,
    };

    setReflectMetadata(target, eventMetadataReflectKey, metadata);

    if (options.transports !== undefined && options.transports.length > 0) {
      const routeMetadata: MessageRouteMetadata = {
        message: target,
        transports: options.transports,
      };

      updateOwnReflectMetadata(
        Reflect,
        eventRouteMetadataReflectKey,
        buildEmptyArrayMetadata,
        buildArrayMetadataWithElement(routeMetadata),
      );
    }
  };
}
