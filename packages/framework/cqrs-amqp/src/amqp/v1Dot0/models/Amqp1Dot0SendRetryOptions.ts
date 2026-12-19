import { type Amqp1Dot0SendError } from '../errors/Amqp1Dot0SendError.js';

export interface Amqp1Dot0SendRetryOptions {
  backoff?: (attempt: number) => number;
  maxAttempts?: number;
  maxElapsedTime?: number;
  maxPendingRetries?: number;
  shouldRetry?: (error: Amqp1Dot0SendError) => boolean;
}
