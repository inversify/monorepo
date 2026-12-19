/**
 * Why an AMQP 1.0 send attempt failed.
 *
 * - `closed`: the transport was closed.
 * - `disconnected`: the connection or the link could not be used, or was lost
 *   before the peer settled the message.
 * - `modified`: the peer settled the message as `modified`. It was not
 *   processed.
 * - `rejected`: the peer settled the message as `rejected`.
 * - `released`: the peer settled the message as `released`. It was not
 *   processed.
 * - `timeout`: the attempt did not finish within `sendTimeout`.
 * - `undeliverable`: the peer settled the message as `modified` with
 *   `undeliverable-here`, so it does not take this message.
 * - `unknown`: the peer settled the message without a recognized outcome.
 */
export type Amqp1Dot0SendFailureReason =
  | 'closed'
  | 'disconnected'
  | 'modified'
  | 'rejected'
  | 'released'
  | 'timeout'
  | 'undeliverable'
  | 'unknown';
