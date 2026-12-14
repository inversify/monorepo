// Begin-example
import {
  CqrsProvider,
  Event,
  EventHandler,
  type CqrsEventHandler,
} from '@inversifyjs/framework-cqrs';
import { Container } from 'inversify';

const published: string[] = [];

@Event({
  identifier: 'order.placed',
})
class OrderPlaced {
  constructor(public readonly id: string) {}
}

@EventHandler({
  event: OrderPlaced,
})
class NotifyOrderPlacedHandler implements CqrsEventHandler<OrderPlaced> {
  public handle(event: OrderPlaced): void {
    published.push(`notify:${event.id}`);
  }
}

@EventHandler({
  event: OrderPlaced,
})
class AuditOrderPlacedHandler implements CqrsEventHandler<OrderPlaced> {
  public async handle(event: OrderPlaced): Promise<void> {
    await Promise.resolve();

    published.push(`audit:${event.id}`);
  }
}

async function waitForEventHandlers(): Promise<void> {
  await new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

export async function publishOrderPlaced(): Promise<{
  afterHandlers: string[];
  afterSend: string[];
}> {
  const container: Container = new Container();
  const provider: CqrsProvider = new CqrsProvider();

  container.bind(NotifyOrderPlacedHandler).toSelf();
  container.bind(AuditOrderPlacedHandler).toSelf();

  await provider.provide(container);

  provider.getEventBus().send(new OrderPlaced('order-1'));

  const afterSend: string[] = [...published];

  // send() returns before handlers finish.
  await waitForEventHandlers();

  return {
    afterHandlers: [...published],
    afterSend,
  };
}
// End-example
