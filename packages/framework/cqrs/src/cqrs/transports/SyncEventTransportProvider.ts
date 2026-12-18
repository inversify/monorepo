import {
  SyncTransportProvider,
  type SyncTransportParams,
} from './SyncTransportProvider.js';

export type SyncEventHandlerErrorReporter = (
  event: object,
  error: unknown,
) => void;

/**
 * The sync transport of the event bus: each handler failure is reported as
 * soon as it happens, so a handler that never settles cannot hide the others'
 * failures.
 */
export class SyncEventTransportProvider extends SyncTransportProvider {
  readonly #reportHandlerError: SyncEventHandlerErrorReporter;

  constructor(reportHandlerError: SyncEventHandlerErrorReporter) {
    super();

    this.#reportHandlerError = reportHandlerError;
  }

  /**
   * Resolves once every handler settled. Handler failures are reported, not
   * thrown: only a missing route rejects.
   */
  public async send(event: object, type: SyncTransportParams): Promise<void> {
    await Promise.all(
      this._startHandlers(event, type).map(
        async (execution: Promise<void>): Promise<void> => {
          try {
            await execution;
          } catch (error: unknown) {
            this.#reportHandlerError(event, error);
          }
        },
      ),
    );
  }
}
