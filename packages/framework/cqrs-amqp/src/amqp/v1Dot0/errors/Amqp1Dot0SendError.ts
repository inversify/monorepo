import { type Amqp1Dot0SendFailureReason } from '../models/Amqp1Dot0SendFailureReason.js';
import { type Amqp1Dot0TransportParams } from '../models/Amqp1Dot0TransportParams.js';

export interface Amqp1Dot0SendErrorOptions {
  readonly attempts: number;
  readonly cause?: unknown;
  readonly inDoubt: boolean;
  readonly params: Amqp1Dot0TransportParams;
  readonly reason: Amqp1Dot0SendFailureReason;
}

/**
 * The error a send rejects with once the transport gives the message up.
 */
export class Amqp1Dot0SendError extends Error {
  /**
   * Attempts made before giving the message up. `0` when the transport was
   * already closed.
   */
  public readonly attempts: number;
  /**
   * `true` when the last attempt handed the message to the link and no
   * outcome arrived: the peer may have received it, so sending it again can
   * produce a duplicate. `false` when the peer certainly did not accept it.
   */
  public readonly inDoubt: boolean;
  public readonly params: Amqp1Dot0TransportParams;
  /**
   * Why the last attempt failed.
   */
  public readonly reason: Amqp1Dot0SendFailureReason;

  constructor(message: string, options: Amqp1Dot0SendErrorOptions) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );

    this.attempts = options.attempts;
    this.inDoubt = options.inDoubt;
    this.name = 'Amqp1Dot0SendError';
    this.params = options.params;
    this.reason = options.reason;
  }
}
