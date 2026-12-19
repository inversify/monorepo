import { type Amqp1Dot0SendError } from '../errors/Amqp1Dot0SendError.js';

export interface Amqp1Dot0SendRetryOptions {
  /**
   * Delay, in milliseconds, before the next attempt. Receives the number of
   * attempts made so far, starting at `1`. Defaults to an exponential backoff
   * with full jitter, starting at 100 milliseconds and capped at 10 seconds.
   */
  backoff?: (attempt: number) => number;
  /**
   * Maximum number of attempts, the first one included. Defaults to `10`.
   */
  maxAttempts?: number;
  /**
   * Time, in milliseconds since the first attempt, after which no attempt is
   * started. A retry whose delay would end past it is not scheduled. No time
   * budget by default.
   */
  maxElapsedTime?: number;
  /**
   * Maximum number of sends waiting for a retry at the same time. A failed
   * send that would exceed it is given up instead. Defaults to `10000`.
   */
  maxPendingRetries?: number;
  /**
   * Decides whether a failed attempt is retried. It is not called once the
   * transport is closed or the connection is down for good, since those never
   * recover. The default retries only attempts the peer certainly did not
   * accept: `released` and `modified` outcomes, and `disconnected` or
   * `timeout` failures that are not `inDoubt`.
   */
  shouldRetry?: (error: Amqp1Dot0SendError) => boolean;
}
