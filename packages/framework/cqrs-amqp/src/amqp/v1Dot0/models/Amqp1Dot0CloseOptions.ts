export interface Amqp1Dot0CloseOptions {
  /**
   * Time, in milliseconds, `close()` waits for sends in progress, including
   * sends waiting for a retry, before closing the connections. Sends made
   * while waiting are accepted and waited for too. Defaults to `0`: pending
   * sends are given up right away.
   */
  drainTimeout?: number;
}
