import { getOwnReflectMetadata } from '@inversifyjs/reflect-metadata-utils';
import { type ServiceIdentifier } from 'inversify';

import { commandMetadataReflectKey } from '../../reflectMetadata/data/commandMetadataReflectKey.js';
import { eventMetadataReflectKey } from '../../reflectMetadata/data/eventMetadataReflectKey.js';
import { type CommandMetadata } from '../models/CommandMetadata.js';
import { type EventMetadata } from '../models/EventMetadata.js';
import { HandlerRouter } from './HandlerRouter.js';

/**
 * Routes commands and events to their handlers. A message may have any number
 * of handlers.
 */
export class MessageHandlerRouter extends HandlerRouter<
  object,
  ServiceIdentifier[]
> {
  protected override _appendHandler(
    result: ServiceIdentifier[] | undefined,
    serviceIdentifier: ServiceIdentifier,
    // oxlint-disable-next-line typescript/no-unsafe-function-type
    _inputType: Function,
  ): ServiceIdentifier[] {
    const serviceIdentifierList: ServiceIdentifier[] = result ?? [];

    serviceIdentifierList.push(serviceIdentifier);

    return serviceIdentifierList;
  }

  protected override _getInputIdentifier(
    message: object,
  ): string | symbol | undefined {
    return (
      getOwnReflectMetadata<CommandMetadata>(
        message.constructor,
        commandMetadataReflectKey,
      )?.identifier ??
      getOwnReflectMetadata<EventMetadata>(
        message.constructor,
        eventMetadataReflectKey,
      )?.identifier
    );
  }
}
