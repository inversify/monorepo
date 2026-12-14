// Begin-example
import {
  Command,
  CommandHandler,
  CqrsProvider,
  SyncTransportDeclaration,
  type CqrsCommandHandler,
} from '@inversifyjs/framework-cqrs';
import { Container } from 'inversify';

const placedOrderIds: string[] = [];

@Command({
  identifier: 'order.place',
})
class PlaceOrder {
  constructor(
    public readonly id: string,
    public readonly sku: string,
  ) {}
}

@Command({
  identifier: 'order.place',
})
class ExternalPlaceOrder {
  constructor(
    public readonly id: string,
    public readonly sku: string,
  ) {}
}

@CommandHandler({
  command: PlaceOrder,
  transports: [new SyncTransportDeclaration()],
})
class PlaceOrderHandler implements CqrsCommandHandler<PlaceOrder> {
  public handle(command: PlaceOrder): void {
    placedOrderIds.push(command.id);
  }
}

export async function placeOrders(): Promise<string[]> {
  const container: Container = new Container();
  const provider: CqrsProvider = new CqrsProvider();

  container.bind(PlaceOrderHandler).toSelf();

  await provider.provide(container);

  await provider.getCommandBus().send(new PlaceOrder('order-1', 'sku-1'));
  await provider
    .getCommandBus()
    .send(new ExternalPlaceOrder('order-2', 'sku-2'));

  return [...placedOrderIds];
}
// End-example
