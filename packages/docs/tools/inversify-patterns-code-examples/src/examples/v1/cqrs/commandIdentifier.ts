// Begin-example
import {
  Command,
  CommandHandler,
  CqrsProvider,
  SyncTransportDeclaration,
  type CqrsCommandHandler,
} from '@inversifyjs/framework-cqrs';
import {
  Container,
  inject,
  injectable,
  type ServiceIdentifier,
} from 'inversify';

const placedOrderIdsServiceIdentifier: ServiceIdentifier<string[]> =
  Symbol.for('placedOrderIds');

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

@injectable()
@CommandHandler({
  command: PlaceOrder,
  transports: [new SyncTransportDeclaration()],
})
class PlaceOrderHandler implements CqrsCommandHandler<PlaceOrder> {
  readonly #placedOrderIds: string[];

  constructor(
    @inject(placedOrderIdsServiceIdentifier) placedOrderIds: string[],
  ) {
    this.#placedOrderIds = placedOrderIds;
  }

  public handle(command: PlaceOrder): void {
    this.#placedOrderIds.push(command.id);
  }
}

export async function placeOrders(): Promise<string[]> {
  const placedOrderIds: string[] = [];
  const container: Container = new Container();
  const provider: CqrsProvider = new CqrsProvider();

  container
    .bind(placedOrderIdsServiceIdentifier)
    .toConstantValue(placedOrderIds);
  container.bind(PlaceOrderHandler).toSelf();

  await provider.provide(container);

  await provider.getCommandBus().send(new PlaceOrder('order-1', 'sku-1'));
  await provider
    .getCommandBus()
    .send(new ExternalPlaceOrder('order-2', 'sku-2'));

  return [...placedOrderIds];
}
// End-example
