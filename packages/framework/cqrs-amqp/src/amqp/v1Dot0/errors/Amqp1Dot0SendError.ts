import { type Amqp1Dot0SendFailureReason } from '../models/Amqp1Dot0SendFailureReason.js';
import { type Amqp1Dot0TransportParams } from '../models/Amqp1Dot0TransportParams.js';

export interface Amqp1Dot0SendErrorOptions {
  readonly attempts: number;
  readonly cause?: unknown;
  readonly inDoubt: boolean;
  readonly params: Amqp1Dot0TransportParams;
  readonly reason: Amqp1Dot0SendFailureReason;
}

export class Amqp1Dot0SendError extends Error {
  public readonly attempts: number;
  public readonly inDoubt: boolean;
  public readonly params: Amqp1Dot0TransportParams;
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
