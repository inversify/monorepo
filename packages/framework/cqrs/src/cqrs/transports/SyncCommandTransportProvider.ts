import {
  SyncTransportProvider,
  type SyncTransportParams,
} from './SyncTransportProvider.js';

/**
 * The sync transport of the command bus: `send()` waits for every handler.
 */
export class SyncCommandTransportProvider extends SyncTransportProvider {
  /**
   * Once every handler settled, a failure is thrown as is, or as an
   * AggregateError, in registration order, when several handlers failed.
   */
  public async send(message: object, type: SyncTransportParams): Promise<void> {
    const results: PromiseSettledResult<void>[] = await Promise.allSettled(
      this._startHandlers(message, type),
    );

    const errors: unknown[] = results
      .filter(
        (result: PromiseSettledResult<void>): result is PromiseRejectedResult =>
          result.status === 'rejected',
      )
      .map((result: PromiseRejectedResult): unknown => result.reason);

    if (errors.length === 1) {
      throw errors[0];
    }

    if (errors.length > 1) {
      throw new AggregateError(
        errors,
        `${String(errors.length)} handlers failed for message ${message.constructor.name}`,
      );
    }
  }
}
