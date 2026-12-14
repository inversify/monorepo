// Begin-example
import {
  CqrsProvider,
  Event,
  EventHandler,
  type CqrsEventHandler,
} from '@inversifyjs/framework-cqrs';
import { ConsoleLogger } from '@inversifyjs/logger';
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

export async function publishWithLogger(): Promise<string[]> {
  const container: Container = new Container();
  const provider: CqrsProvider = new CqrsProvider([], {
    logger: new ConsoleLogger('cqrs'),
  });

  container.bind(RecordOrderPlacedHandler).toSelf();

  await provider.provide(container);

  provider.getEventBus().send(new OrderPlaced('order-1'));

  await waitForEventHandlers();

  return [...published];
}
// End-example
