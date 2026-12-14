// Begin-example
import {
  Command,
  CommandHandler,
  CqrsProvider,
  Query,
  QueryHandler,
  SyncTransportDeclaration,
  type CqrsCommandHandler,
  type CqrsQueryHandler,
} from '@inversifyjs/framework-cqrs';
import {
  Container,
  inject,
  injectable,
  type ServiceIdentifier,
} from 'inversify';

interface Order {
  id: string;
  sku: string;
}

@Command({
  identifier: 'order.place',
})
class PlaceOrder {
  constructor(
    public readonly id: string,
    public readonly sku: string,
  ) {}
}

@Query({
  identifier: 'order.get',
})
class GetOrder {
  constructor(public readonly id: string) {}
}

@injectable()
class OrderStore {
  readonly #orders: Map<string, Order> = new Map();

  public get(id: string): Order | undefined {
    return this.#orders.get(id);
  }

  public save(order: Order): void {
    this.#orders.set(order.id, order);
  }
}

const orderStoreServiceIdentifier: ServiceIdentifier<OrderStore> =
  Symbol.for('orderStore');

@injectable()
@CommandHandler({
  command: PlaceOrder,
  transports: [new SyncTransportDeclaration()],
})
class PlaceOrderHandler implements CqrsCommandHandler<PlaceOrder> {
  constructor(
    @inject(orderStoreServiceIdentifier)
    private readonly orders: OrderStore,
  ) {}

  public handle(command: PlaceOrder): void {
    this.orders.save({
      id: command.id,
      sku: command.sku,
    });
  }
}

@injectable()
@QueryHandler({
  query: GetOrder,
})
class GetOrderHandler implements CqrsQueryHandler<GetOrder, Order | undefined> {
  constructor(
    @inject(orderStoreServiceIdentifier)
    private readonly orders: OrderStore,
  ) {}

  public handle(query: GetOrder): Order | undefined {
    return this.orders.get(query.id);
  }
}

export async function placeAndReadOrder(): Promise<Order | undefined> {
  const container: Container = new Container();
  const provider: CqrsProvider = new CqrsProvider();

  container.bind(orderStoreServiceIdentifier).to(OrderStore).inSingletonScope();

  container.bind(PlaceOrderHandler).toSelf();
  container.bind(GetOrderHandler).toSelf();

  await provider.provide(container);

  await provider.getCommandBus().send(new PlaceOrder('order-1', 'sku-1'));

  return provider
    .getQueryBus()
    .send<Order | undefined>(new GetOrder('order-1'));
}
// End-example
