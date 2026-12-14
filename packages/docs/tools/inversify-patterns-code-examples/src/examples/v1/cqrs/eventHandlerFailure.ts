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
class FailOrderPlacedHandler implements CqrsEventHandler<OrderPlaced> {
  public handle(): void {
    throw new Error('audit log failed');
  }
}

@EventHandler({
  event: OrderPlaced,
})
class RecordOrderPlacedHandler implements CqrsEventHandler<OrderPlaced> {
  public handle(event: OrderPlaced): void {
    published.push(event.id);
  }
}

async function waitForEventHandlers(): Promise<void> {
  await new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

export async function publishWithFailure(): Promise<string[]> {
  const container: Container = new Container();
  const provider: CqrsProvider = new CqrsProvider([], {
    logger: false,
  });

  container.bind(FailOrderPlacedHandler).toSelf();
  container.bind(RecordOrderPlacedHandler).toSelf();

  await provider.provide(container);

  provider.getEventBus().send(new OrderPlaced('order-1'));

  await waitForEventHandlers();

  return [...published];
}
// End-example
