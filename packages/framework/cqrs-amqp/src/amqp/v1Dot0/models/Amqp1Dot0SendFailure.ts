import { type Amqp1Dot0SendError } from '../errors/Amqp1Dot0SendError.js';

export interface Amqp1Dot0SendFailure {
  readonly error: Amqp1Dot0SendError;
  readonly message: object;
}
