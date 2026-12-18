import { type Amqp1Dot0Message } from './Amqp1Dot0Message.js';

/**
 * A command or event handler that receives messages from the AMQP 1.0
 * transport.
 */
export interface Amqp1Dot0MessageHandler<TMessage extends object = object> {
  /**
   * Builds the command or event carried by a received AMQP message.
   *
   * Returning `undefined` skips this handler for the message, which lets
   * handlers sharing an address ignore messages meant for other handlers.
   */
  deserialize(
    message: Amqp1Dot0Message,
  ): Promise<TMessage | undefined> | TMessage | undefined;
  handle(message: TMessage): Promise<void> | void;
}
