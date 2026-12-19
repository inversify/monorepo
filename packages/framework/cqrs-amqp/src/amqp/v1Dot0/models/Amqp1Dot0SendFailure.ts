import { type Amqp1Dot0SendError } from '../errors/Amqp1Dot0SendError.js';

/**
 * A message the transport gave up, as passed to `onSendFailure`.
 */
export interface Amqp1Dot0SendFailure {
  /**
   * The error the send rejects with.
   */
  readonly error: Amqp1Dot0SendError;
  /**
   * The command or event that was sent.
   */
  readonly message: object;
}
